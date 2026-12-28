// 后台主循环：连上 Orca、注入、换皮肤、推数据、存设置。断了就等一会儿再连，自己不退。
import fs from 'node:fs';
import { VERSION } from '../identity.mjs';
import { OrcaLink } from './orca-link.mjs';
import { serveControl } from './control.mjs';
import { readAgentsByCli } from './orca-cli.mjs';
import { createAccounts, createQuotaLedger, fetchUserQuota, QUOTA_UNKNOWN } from './quota.mjs';
import { Look, lookPage, takeOff, writePlugin } from './look.mjs';
import { createPages } from './pages.mjs';
import { createRoster, NOBODY_KNOWS } from './roster.mjs';
import { listSkins, loadSkin, sizes } from './scripts.mjs';

const RETRY_MS = [500, 1000, 2000, 3000, 5000];
const AGENTS_MS = { seen: 5000, unseen: 60_000 }; // 有窗口看得见时勤一点
const QUOTA_MS = 60_000;
const USER_QUOTA_MS = 5 * 60_000;
const REFRESH_GAP_MS = 5000;
const HINT_GAP_MS = 1500;
const CLI_MS = 60_000;
const LOST_MS = 60_000; // 这么久都读不到 agent，就老实说不知道

const wait = (ms, signal) => new Promise((resolve) => {
  if (signal?.aborted) { resolve(); return; }
  const done = () => { clearTimeout(timer); signal?.removeEventListener('abort', done); resolve(); };
  const timer = setTimeout(done, ms);
  signal?.addEventListener('abort', done, { once: true });
});

/** 皮肤目录：有哪些、现在该用哪套、哪套挂不上和为什么。 */
export class SkinShelf {
  #errors = new Map(); // id → { build, error, retry }

  constructor({ extra, commonBytes = 0 } = {}) {
    Object.assign(this, { extra, commonBytes });
  }

  /** 每次都重新看硬盘：做皮肤的人改完文件，切一下就能看到。 */
  pick(wanted) {
    const all = listSkins({ extra: this.extra });
    const entry = all.find((item) => item.id === wanted) ?? all[0];
    if (!entry) return null;
    const skin = loadSkin(entry, { commonBytes: this.commonBytes });
    if (skin.error) this.#errors.set(skin.id, { build: skin.build, error: skin.error, retry: false });
    return skin;
  }

  broken(id) { return this.#errors.has(id); }

  /** retry：皮肤没毛病，只是这一次没换成。换成了哪套以后，这种就都不提了。 */
  note(skin, error, retry = false) {
    if (error) { this.#errors.set(skin.id, { build: skin.build, error, retry }); return; }
    this.#errors.delete(skin.id);
    for (const [id, item] of this.#errors) if (item.retry) this.#errors.delete(id);
  }

  /** 给设置面板的：{ current, error, list: [{ id, name: { zh, en }, error, retry }] }。error 是原始原因，给日志和命令行；给人看的话在部件 settings 里写。 */
  catalog(current) {
    const list = listSkins({ extra: this.extra }).map(({ id, name }) => ({ id, name, error: this.#errors.get(id)?.error ?? null, retry: this.#errors.get(id)?.retry ?? false }));
    return { current: current?.id ?? null, error: current ? this.#errors.get(current.id)?.error ?? null : '一套皮肤都没有', list };
  }
}

export class Daemon {
  #stop = new AbortController();
  #timers = {};
  #lastAgents = 0;
  #lastCli = 0;
  #agentsSeenAt = 0;
  #data = { agents: NOBODY_KNOWS, quota: QUOTA_UNKNOWN };
  #warned = new Set();
  #wearing = 0; // 第几次要求换皮肤
  #queue = Promise.resolve();
  #accounts = createAccounts();
  #userRows = []; // 自己配的接口上次读到的，Orca 报出号以后要重新记到那个号头上
  #userAt = 0;
  #asked = 0; // 上次点刷新是什么时候
  skin = null;
  state = 'waiting';

  constructor({ paths, dataDir, common, extra, settings, log }) {
    Object.assign(this, { paths, dataDir, build: common.build, settings, log });
    this.shelf = new SkinShelf({ extra, commonBytes: sizes(common.scripts).reduce((sum, item) => sum + item.bytes, 0) });
    this.roster = createRoster();
    this.ledger = createQuotaLedger({ file: paths.quota });
    this.pages = createPages({ file: paths.pages });
    this.look = new Look({ file: paths.look, log });
    this.link = new OrcaLink({ dataDir, scripts: common.scripts, log });
    this.link.on('window', (win) => this.#welcome(win));
    this.link.on('message', (win, message) => this.#hear(win, message));
    this.link.on('disconnected', () => {
      this.state = 'waiting';
      this.#quiet();
      if (!this.#stop.signal.aborted) this.log('和 Orca 的连接断了，等它回来');
    });
  }

  #quiet() {
    for (const timer of Object.values(this.#timers)) clearTimeout(timer);
  }

  #later(name, ms, fn) {
    clearTimeout(this.#timers[name]);
    this.#timers[name] = setTimeout(() => fn().catch((error) => this.log(`${name} 出错：${error.message}`)), Math.max(0, ms));
  }

  /** @returns {Promise<boolean>} 已经有一份在跑就返回 false */
  async run() {
    const server = await serveControl(this.paths.control, (message) => this.#command(message));
    if (!server) return false;
    this.log(`后台启动，版本 ${VERSION}（${this.build}）`);
    this.#choose();
    const { signal } = this.#stop;
    let tries = 0;
    while (!signal.aborted) {
      let done;
      try {
        await this.link.connect();
        if (signal.aborted) break;
        this.state = 'connected';
        tries = 0;
        this.log(`连上 Orca，窗口 ${this.link.live().length} 个`);
        this.#askAgents(0);
        this.#askQuota(0);
        if (this.link.connection && !this.link.connection.closed) {
          await new Promise((resolve) => {
            done = resolve;
            this.link.once('disconnected', done);
            signal.addEventListener('abort', done, { once: true });
          });
        }
      } catch (error) {
        if (tries === 0) this.log(`还连不上：${error.message}`);
        tries += 1;
      } finally {
        if (done) {
          this.link.off('disconnected', done);
          signal.removeEventListener('abort', done);
        }
      }
      if (!signal.aborted) await wait(RETRY_MS[Math.min(tries, RETRY_MS.length - 1)], signal);
    }
    this.#quiet();
    const cleaned = await this.link.teardown();
    this.link.close();
    this.log(`后台停下，收拾了 ${cleaned} 个窗口`);
    await new Promise((resolve) => server.close(resolve));
    return true;
  }

  stop() {
    this.#stop.abort();
  }

  // ── 皮肤 ────────────────────────────────────────────────

  #choose() {
    this.skin = this.shelf.pick(this.settings.current.skin);
    for (const note of this.skin?.notes ?? []) this.log(`皮肤 ${this.skin.id}：${note}`);
  }

  async #dress(win) {
    const { skin } = this;
    if (!skin) return null;
    const result = await win.useSkin(skin, this.log).catch((error) => ({ id: skin.id, ok: false, error: error.message, retry: true }));
    if (!result || skin !== this.skin) return result; // 又换了一套，以后来的为准
    this.shelf.note(skin, result.ok ? null : result.error, result.retry);
    if (!result.ok) this.log(`皮肤 ${skin.id} 挂不上，退回 Orca 原样：${result.error}`);
    return result;
  }

  /** 接连点几套时排着队换，还没轮到的只换最后那套。 */
  #wear() {
    const ticket = this.#wearing += 1;
    const turn = this.#queue.then(() => (ticket === this.#wearing ? this.#change() : []));
    this.#queue = turn.catch((error) => this.log(`换皮肤出错：${error.message}`));
    return turn;
  }

  async #change() {
    this.#choose();
    const live = this.link.live();
    // Orca 自己的颜色要绕一圈才到页面上，比皮肤晚。叫页面先收着，和皮肤一起露出来。
    const both = Boolean(this.look.plugin);
    const tell = (method, ...args) => Promise.all(live.map((win) => win.call(method, ...args).catch(() => {})));
    const colors = both ? tell('holdColors').then(() => this.#paintOrca()).then((changed) => tell('colorsSettled', changed)) : null;
    const results = await Promise.all(live.map((win) => this.#dress(win)));
    await colors;
    if (both) await tell('dropColors');
    await this.link.broadcast('receive', { skins: this.shelf.catalog(this.skin) });
    if (both && results.some((item) => item && !item.ok)) await this.#paintOrca(); // 挂不上，颜色也退回用户自己的
    return results;
  }

  // ── Orca 自己的颜色 ─────────────────────────────────────

  #lookPage() {
    const win = this.#pick();
    return win && lookPage(win);
  }

  /** 该穿哪套就让 Orca 穿哪套；总开关关了、皮肤挂不上、这套没配主题，都换回用户原来的。@returns 变了没有 */
  async #paintOrca() {
    const page = this.look.plugin && this.#lookPage();
    if (!page) return false;
    const theme = this.settings.current.enabled && this.skin && !this.shelf.broken(this.skin.id) ? this.skin.theme : null;
    try {
      const began = performance.now();
      const { changed, reason } = await this.look.wear(theme, page);
      if (changed) this.log(`Orca 的颜色${theme ? `换成 ${this.skin.id} 那套` : '换回你原来的'}，用了 ${Math.round(performance.now() - began)} 毫秒`);
      else if (reason) this.#once(`look ${reason}`, `Orca 的颜色没换成：${reason}`);
      return changed;
    } catch (error) {
      this.#once(`look ${error.message}`, `Orca 的颜色没换成：${error.message}`);
      return false;
    }
  }

  /** 装或拆配色插件。装要人批准：第一次带回 Orca 说的权限和号码，点了头再带着号码来。 */
  async #theme({ on, approval }) {
    const page = this.#lookPage();
    if (!page) return { ok: false, reason: 'Orca 没开着，打开它再试' };
    if (!on) return takeOff(this.look, page, this.paths);
    const reply = await page.install(writePlugin(this.paths.plugin), approval);
    if (!reply?.ok) return { ok: false, reason: reply?.reason ?? '没有回话', approval: reply?.code === 'approval_required' || reply?.code === 'approval_stale' ? reply.data : null };
    this.look.setPlugin(reply.result.pluginKey);
    await this.#paintOrca();
    return { ok: true, plugin: reply.result.pluginKey, theme: Boolean(this.skin?.theme) };
  }

  async #welcome(win) {
    if (win.info?.legacy) this.log('这个窗口里还有旧版外观，先让开；旧版卸掉以后几秒内自己出来，不用刷新窗口');
    try {
      await win.call('receive', { settings: this.settings.current, ...this.#data, skins: this.shelf.catalog(this.skin) });
      await this.#dress(win);
      await win.call('receive', { skins: this.shelf.catalog(this.skin) });
      this.#paintOrca();
    } catch (error) {
      this.log(`推送失败：${error.message}`);
    }
  }

  #hear(win, message) {
    switch (message?.type) {
      case 'set':
        return this.change(message.key, message.value).then((reply) => win.call('receive', { saved: { ok: reply.ok, reason: reply.ok ? null : reply.code ?? 'refused' } })).catch((error) => this.log(`回话失败：${error.message}`));
      case 'refresh-quota': {
        // 用户在额度面板里点了刷新：让 Orca 先去问一遍，再读。
        if (this.state !== 'connected' || Date.now() - this.#asked < REFRESH_GAP_MS) return undefined;
        this.#asked = Date.now();
        this.#userAt = 0;
        return win.call('refreshLimits').catch(() => {}).then(() => this.#askQuota(0));
      }
      case 'window':
        Object.assign(win.info ?? {}, { visible: message.visible === true, focused: message.focused === true });
        return message.visible ? this.#askAgents(0) : undefined;
      case 'hint': return this.#askAgents(0);
      case 'scheme': return this.#paintOrca();
      case 'warm': return this.look.plugin ? win.call('look', 'warm', this.look.plugin).catch(() => {}) : undefined;
      case 'part-failed': return this.log(`部件 ${message.part} 出错，已撤掉${message.skin ? `（只在皮肤 ${message.skin} 里）` : ''}。${message.step}：${message.error}`);
      case 'part-rejected': return this.log(`部件 ${message.part} 没装上${message.skin ? `（皮肤 ${message.skin}）` : ''}：${message.error}`);
      case 'part-log': return this.log(`部件 ${message.part}：${message.message}`);
      default: return undefined;
    }
  }

  /** 改一项设置：先让窗口变，再落盘，点下去不用等硬盘。换皮肤要等所有窗口都换好了才回话。 */
  async change(key, value) {
    const known = key !== 'skin' || value === null || listSkins({ extra: this.shelf.extra }).some((item) => item.id === value);
    const reply = known ? this.settings.change(key, value) : { ok: false, reason: `没有叫 ${value} 的皮肤` };
    if (!reply.ok) {
      this.log(reply.reason);
      return reply;
    }
    const began = performance.now();
    const told = this.link.broadcast('receive', { settings: reply.settings });
    const windows = key === 'skin' ? await this.#wear() : [];
    if (key === 'enabled') this.#paintOrca();
    await told;
    const whole = Math.round(performance.now() - began);
    try {
      this.settings.save();
    } catch (error) {
      this.log(`设置没存上：${error.message}`);
      return { ...reply, ok: false, code: 'disk', reason: `已经生效，但没存上，重启后会变回去：${error.message}` };
    }
    if (key !== 'skin') return reply;
    const failed = windows.find((item) => item && !item.ok)?.error ?? this.skin?.error;
    const slow = Math.max(0, ...windows.map((item) => item?.ms ?? 0));
    if (failed) return { ...reply, windows, warning: `已选 ${this.skin.id}，但它挂不上，现在是 Orca 原样：${failed}` };
    this.log(`换成皮肤 ${this.skin.id}，页面里用了 ${slow} 毫秒，后台前后一共 ${whole}`);
    return { ...reply, windows };
  }

  // ── 取数 ────────────────────────────────────────────────

  // 问哪个窗口都一样，优先问正看着的。
  #pick() {
    const live = this.link.live();
    return live.find((win) => win.info.focused) ?? live.find((win) => win.info.visible) ?? live[0] ?? null;
  }

  #askAgents(delay) {
    this.#later('agent', Math.max(delay, this.#lastAgents + HINT_GAP_MS - Date.now()), async () => {
      this.#lastAgents = Date.now();
      const win = this.#pick();
      if (win) {
        let rows = (await this.#collect(win, { agents: true })).agents ?? null;
        if (rows === null && Date.now() - this.#lastCli > CLI_MS) {
          this.#lastCli = Date.now();
          rows = await readAgentsByCli({ dataDir: this.dataDir });
          this.#once('cli', rows ? '页面接口读不到 agent，改用 orca 命令行' : 'agent 状态读不到');
        }
        if (rows) this.#agentsSeenAt = Date.now();
        await this.#stepRoster(rows);
      }
      if (this.state === 'connected') this.#askAgents(this.link.live().some((item) => item.info.visible) ? AGENTS_MS.seen : AGENTS_MS.unseen);
    });
  }

  /** 有新快照就对账；没有的话，只让“刚开工”“做完”这些到点变样。 */
  async #stepRoster(rows) {
    if (!rows && Date.now() - this.#agentsSeenAt > LOST_MS) return this.#publish('agents', NOBODY_KNOWS);
    const { table, nextAt } = this.roster.step(rows);
    if (nextAt) this.#later('roster', nextAt - Date.now() + 20, () => this.#stepRoster(null));
    return this.#agentsSeenAt ? this.#publish('agents', table) : undefined;
  }

  #askQuota(delay) {
    this.#later('quota', delay, async () => {
      const win = this.#pick();
      if (win) {
        const { quota } = await this.#collect(win, { quota: true });
        const { rows, learned } = this.#accounts.assign(quota ?? []);
        const fresh = await this.#userQuota();
        const own = this.#accounts.adopt(fresh ?? (learned ? this.#userRows : []));
        // 实测的先记，会话顺带报的后记，头一回见到的旧值才比得出是沿用的。
        if (quota || own.length) {
          this.ledger.take([...own, ...rows]);
          const current = this.#accounts.current();
          const quota = this.ledger.view(current);
          await this.#publish('quota', { ...quota, pages: this.pages.arrange(quota.list, current) });
        }
      }
      if (this.state === 'connected') this.#askQuota(win ? QUOTA_MS : 2000);
    });
  }

  /** @returns 还没到时间、没配、读不到都是 null */
  async #userQuota() {
    if (Date.now() - this.#userAt < USER_QUOTA_MS) return null;
    this.#userAt = Date.now();
    const url = readSources(this.paths.sources).quotaUrl;
    if (!url) {
      this.#userRows = [];
      return null;
    }
    try {
      return this.#userRows = await fetchUserQuota(url);
    } catch (error) {
      this.#once(`user ${error.message}`, `自己配的额度接口读不到：${error.message}`);
      return null;
    }
  }

  async #collect(win, what) {
    try {
      return await win.call('collect', what) ?? {};
    } catch (error) {
      this.#once(`collect ${error.message}`, `取数失败：${error.message}`);
      return {};
    }
  }

  #once(key, message) {
    if (this.#warned.has(key)) return;
    this.#warned.add(key);
    this.log(message);
  }

  // 内容和上次一样就不推，页面也就不会白白重画。
  async #publish(key, value) {
    if (JSON.stringify(value) === JSON.stringify(this.#data[key])) return;
    this.#data[key] = value;
    await this.link.broadcast('receive', { [key]: value });
  }

  async #command(message) {
    switch (message?.cmd) {
      case 'status':
        return {
          ok: true, pid: process.pid, version: VERSION, build: this.build, state: this.state,
          windows: this.link.live().map((win) => win.info), settings: this.settings.current, skins: this.shelf.catalog(this.skin),
          theme: { plugin: this.look.plugin, wearing: this.look.wearing },
        };
      case 'set': return this.change(message.key, message.value);
      case 'check': return { ok: true, windows: await Promise.all(this.link.live().map((win) => win.call('check'))) };
      case 'stats': return { ok: true, windows: await Promise.all(this.link.live().map((win) => win.call('stats'))) };
      case 'sources':
        this.#userAt = 0;
        if (this.state === 'connected') this.#askQuota(0);
        return { ok: true };
      case 'theme': return this.#theme(message);
      case 'stop':
        // 你说停，就把 Orca 的颜色也还回去；只是换个新版本重来（keep），留着，免得闪一下。
        if (!message.keep) { const page = this.look.wearing && this.#lookPage(); if (page) await this.look.restore(page).catch((error) => this.log(`Orca 的颜色没还回去：${error.message}`)); }
        setTimeout(() => this.stop(), 20); // 先把回话送出去
        return { ok: true, pid: process.pid };
      default: return { ok: false, reason: '不认识的命令' };
    }
  }
}

export function readSources(file) {
  try {
    const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
    return { quotaUrl: typeof raw.quotaUrl === 'string' ? raw.quotaUrl : null };
  } catch {
    return { quotaUrl: null };
  }
}

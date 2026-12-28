// 找到 Orca 的窗口，注入，盯着：窗口新开、刷新、关掉、Orca 重启都接得上。
import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import path from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { BINDING, PAGE_KEY } from '../identity.mjs';
import { CdpConnection } from './cdp.mjs';

const LATER_MS = 1200; // 换好以后等漫开走完再送不急的素材，别和它抢
const HANDLE = `globalThis[Symbol.for(${JSON.stringify(PAGE_KEY)})]`;

/** 只认 Orca 自己的三种窗口；开发工具、网页标签、插件面板都不碰。 */
export function isOrcaWindow(target) {
  if (target?.type !== 'page') return false;
  let url;
  try { url = new URL(target.url); } catch { return false; }
  return url.protocol === 'file:' && !url.host && /\/out\/renderer\/(?:index|space|popout)\.html$/.test(url.pathname);
}

export function readDebugPort(dataDir) {
  try {
    const port = Number(fs.readFileSync(path.join(dataDir, 'DevToolsActivePort'), 'utf8').split('\n', 1)[0]);
    return Number.isInteger(port) && port > 0 && port < 65536 ? port : null;
  } catch {
    return null;
  }
}

async function browserEndpoint(port) {
  const reply = await fetch(`http://127.0.0.1:${port}/json/version`, {
    signal: AbortSignal.timeout(2000),
    redirect: 'error',
    headers: { connection: 'close' },
  });
  const url = (await reply.json())?.webSocketDebuggerUrl;
  if (!/^ws:\/\/(?:127\.0\.0\.1|localhost)[:/]/.test(url ?? '')) throw new Error('调试端口没有给出地址');
  return url;
}

export class OrcaWindow {
  patience = { moreMs: 6000, everyMs: 300, askMs: 2000 }; // 没等到回话以后，再看多久、隔多久看一次、一次最多等多久

  constructor(link, targetId, sessionId) {
    this.link = link;
    this.targetId = targetId;
    this.sessionId = sessionId;
    this.scriptIds = [];
    this.skinIds = [];
    this.skinBuild = null; // 登记了哪一套
    this.worn = null;      // 页面里现在是哪一套
    this.fed = null;       // 不急的素材给哪一套送齐了
    this.info = null; // 页面里的内核报到以后才有
    this.turn = Promise.resolve();
    this.wanted = 0;
  }

  /** 登记在“新文档一打开就执行”里，窗口刷新后自动重新跑。 */
  async keep(source) {
    return (await this.send('Page.addScriptToEvaluateOnNewDocument', { source })).identifier;
  }

  async forget(identifiers) {
    for (const identifier of identifiers.splice(0)) await this.send('Page.removeScriptToEvaluateOnNewDocument', { identifier });
  }

  /**
   * 换成这套皮肤。连着点好几次时排队，中间那些没轮到的直接跳过。
   * @returns {Promise<{ id, ok, error, ms, retry }|null>} 被后来的一次顶掉时是 null。retry 是说皮肤没毛病，再点一次多半就好
   */
  useSkin(skin, log = () => {}) {
    const ticket = this.wanted += 1;
    const latest = () => ticket === this.wanted;
    const shown = this.turn.then(() => (latest() ? this.#wear(skin, log) : null));
    // 登记（给刷新窗口用的）放在换完以后，不让人等。
    this.turn = shown.then(() => (latest() ? this.#remember(skin) : null)).catch(() => {});
    this.trailing = shown.then((result) => (result?.ok ? this.#trail(skin, latest) : null)).catch(() => {}); // 送不到也不要紧，只是少几样花样
    return shown;
  }

  /** 不急的素材，换好以后一份一份送。中途又换了别的就不送了。 */
  async #trail(skin, latest) {
    const rest = skin.assets.filter((item) => item.later);
    if (!rest.length || this.fed === skin.build) return;
    await wait(this.patience.laterMs ?? LATER_MS);
    for (const { name, mime, base64 } of rest) {
      if (!latest()) return;
      await this.call('stageAsset', skin.build, name, mime, base64);
    }
    this.fed = skin.build;
  }

  /** 代码、素材、“换上”这句话一口气全发过去，页面按顺序收，只等一个来回。 */
  async #wear(skin, log) {
    if (this.worn === skin.build) return { id: skin.id, ok: true, error: null, ms: 0 };
    this.worn = null;
    this.fed = null;
    let fault = null;
    const code = skin.scripts.map(({ name, kind, source }) => this.evaluate(source).catch((error) => {
      if (error.late) return; // 真没跑起来的话，“换上”那句会说缺了什么
      const text = `没跑起来：${error.message.split('\n', 1)[0]}`;
      log(`${name} ${text}`);
      if (kind === 'skin') fault = `skin.js ${text}`;
    }));
    const urgent = skin.assets.filter((item) => !item.later);
    const order = { id: skin.id, build: skin.build, error: skin.error, assets: urgent.map((item) => item.name) };
    const replies = Promise.all([
      this.call('useSkin', order),
      ...urgent.map(({ name, mime, base64 }) => this.call('stageAsset', skin.build, name, mime, base64)),
    ]);
    const result = await replies.then(
      (all) => all.find(Boolean) ?? { id: skin.id, ok: false, error: '页面没有回应', ms: 0, retry: true },
      (error) => { if (!error.late) throw error; return this.#lookAgain(order); },
    );
    await Promise.all(code);
    if (result.ok) this.worn = skin.build;
    return result.ok ? result : { ...result, error: skin.error ?? fault ?? result.error };
  }

  /**
   * 没等到回话，不等于没换上：话已经送到了，多半只是页面忙。去看它现在挂着的是不是这一版，不是就再等几秒。
   * 比 build，不比 id：改了文件重新换同一套时，id 一样，build 不一样。
   */
  async #lookAgain(order) {
    const { moreMs, everyMs, askMs } = this.patience;
    const end = Date.now() + moreMs;
    for (;;) {
      const build = await this.evaluate(`${HANDLE}?.stats().skinBuild`, { timeoutMs: askMs }).catch(() => null);
      if (build === order.build) return { id: order.id, ok: true, error: null, ms: 0 };
      if (Date.now() >= end) break;
      await wait(everyMs);
    }
    // 真没换上。叫页面别再换了、退回 Orca 原样，不然它缓过来以后自己换上，又和 Orca 的颜色对不上。
    const error = '页面太忙，等了很久还没换上';
    this.call('useSkin', { ...order, error }).catch(() => {});
    return { id: order.id, ok: false, error, ms: 0, retry: true };
  }

  async #remember(skin) {
    if (this.skinBuild === skin.build) return;
    await this.forget(this.skinIds);
    for (const { source } of skin.scripts) this.skinIds.push(await this.keep(source));
    this.skinBuild = skin.build;
  }

  send(method, params, options) {
    return this.link.connection.send(method, params, { ...options, sessionId: this.sessionId });
  }

  async evaluate(expression, { awaitPromise = false, timeoutMs } = {}) {
    const reply = await this.send('Runtime.evaluate', { expression, awaitPromise, returnByValue: true }, { timeoutMs });
    if (reply.exceptionDetails) {
      throw new Error(reply.exceptionDetails.exception?.description ?? reply.exceptionDetails.text);
    }
    return reply.result?.value;
  }

  /** 调内核上的一个方法；内核不在就返回 undefined。 */
  call(method, ...args) {
    const list = args.map((arg) => JSON.stringify(arg)).join(', ');
    return this.evaluate(`${HANDLE}?.${method}(${list})`, { awaitPromise: true, timeoutMs: 15000 });
  }
}

export class OrcaLink extends EventEmitter {
  #scripts;
  #dataDir;
  #log;
  connection = null;
  windows = new Map();

  constructor({ dataDir, scripts, log = () => {} }) {
    super();
    this.#dataDir = dataDir;
    this.#scripts = scripts;
    this.#log = log;
  }

  /** 连一次。没有端口、连不上都抛错，由调用的人决定等多久再试。半路失败时当场关掉连接，不留到后面。 */
  async connect() {
    const port = readDebugPort(this.#dataDir);
    if (!port) throw new Error('Orca 没开，或没带调试端口启动');
    if (this.connection) this.close();
    const connection = await CdpConnection.open(await browserEndpoint(port));
    this.connection = connection;
    connection.on('Target.targetCreated', ({ targetInfo }) => this.#consider(targetInfo, connection));
    connection.on('Target.targetInfoChanged', ({ targetInfo }) => this.#consider(targetInfo, connection));
    connection.on('Target.targetDestroyed', ({ targetId }) => { if (this.connection === connection) this.windows.delete(targetId); });
    connection.on('Target.detachedFromTarget', ({ targetId, sessionId }) => {
      if (this.connection !== connection) return;
      for (const [id, win] of this.windows) if (id === targetId || win?.sessionId === sessionId) this.windows.delete(id);
    });
    try {
      const { targetInfos } = await connection.send('Target.getTargets');
      await Promise.all(targetInfos.map((info) => this.#consider(info, connection)));
      await connection.send('Target.setDiscoverTargets', { discover: true });
      if (connection.closed || this.connection !== connection) throw new Error('调试连接断了');
    } catch (error) {
      this.windows.clear();
      if (this.connection === connection) this.connection = null;
      connection.close();
      throw error;
    }
    connection.once('closed', () => {
      this.windows.clear();
      if (this.connection === connection) this.connection = null;
      this.emit('disconnected');
    });
    return port;
  }

  async #consider(info, connection = this.connection) {
    if (!connection || this.connection !== connection || !isOrcaWindow(info) || this.windows.has(info.targetId)) return;
    this.windows.set(info.targetId, null); // 先占位，同一个窗口的事件会连着来好几次
    try {
      const { sessionId } = await connection.send('Target.attachToTarget', { targetId: info.targetId, flatten: true });
      if (this.connection !== connection) return;
      const win = new OrcaWindow(this, info.targetId, sessionId);
      await this.#inject(win, connection);
      if (this.connection !== connection) return;
      this.windows.set(info.targetId, win);
    } catch (error) {
      if (this.connection === connection) this.windows.delete(info.targetId);
      this.#log(`窗口没接上：${error.message}`);
    }
  }

  async #inject(win, connection = this.connection) {
    connection.on(`Runtime.bindingCalled#${win.sessionId}`, ({ name, payload }) => {
      if (this.connection !== connection || name !== BINDING) return;
      let message;
      try { message = JSON.parse(payload); } catch { return; }
      this.#hear(win, message);
    });
    await win.send('Runtime.enable');
    await win.send('Runtime.addBinding', { name: BINDING });
    await win.send('Page.enable');
    for (const { source } of this.#scripts) win.scriptIds.push(await win.keep(source));
    for (const { name, source } of this.#scripts) {
      // 一段脚本写坏了只丢它自己，后面的照常注入。
      await win.evaluate(source).catch((error) => this.#log(`${name} 注入失败：${error.message}`));
    }
    win.info = await win.call('info') ?? null;
    if (win.info && this.connection === connection) this.emit('window', win);
  }

  #hear(win, message) {
    if (message?.type === 'hello') {
      const first = win.info === null;
      win.worn = null; // 新文档，身上什么都没有
      win.info = message.info ?? {};
      // 首次注入由 #inject 收尾；这里只管刷新以后重新报到的。
      if (!first) this.emit('window', win);
      return;
    }
    this.emit('message', win, message);
  }

  live() {
    return [...this.windows.values()].filter((win) => win?.info);
  }

  async broadcast(method, ...args) {
    await Promise.all(this.live().map((win) => win.call(method, ...args).catch((error) => this.#log(`推送失败：${error.message}`))));
  }

  /** 从每个窗口里完整撤掉：内核、样式、登记过的脚本、绑定的函数。 */
  async teardown() {
    let count = 0;
    for (const win of [...this.windows.values()].filter(Boolean)) {
      try {
        await win.forget(win.scriptIds);
        await win.forget(win.skinIds);
        await win.send('Runtime.removeBinding', { name: BINDING });
        await win.evaluate(`${HANDLE}?.destroy(); delete globalThis[${JSON.stringify(BINDING)}]`);
        await win.send('Runtime.disable');
        count += 1;
      } catch (error) {
        this.#log(`窗口没清干净：${error.message}`);
      }
    }
    return count;
  }

  close() {
    const connection = this.connection;
    this.connection = null;
    this.windows.clear();
    connection?.close();
  }
}

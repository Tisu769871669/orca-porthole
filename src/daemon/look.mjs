// 换皮肤时一起换 Orca 自己的颜色和终端配色，走官方插件接口 appearance.apply。
//
// 颜色写在皮肤的 orca/ 目录里，格式就是官方的主题文件。真正动手的是一个很小的 Orca 插件，
// 后台通过页面叫它的 apply 命令，把两段颜色带过去。插件要人点头才能装（node cli.mjs theme on）。
//
// 几件要紧的事：
//   1. 动手之前先把用户原来用的主题记进自己的文件，写稳了才动。
//   2. appearance.apply 会把“跟随系统”改成固定深浅，也会清掉用户自己调过的终端颜色；
//      前者换完马上改回去，后者记着，还原时一起还。
//   3. 用户后来自己在 Orca 里换了主题，就听他的：不抢回来，还原时也不动他新选的那一处。
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { SLUG, TITLE, VERSION } from '../identity.mjs';
import { writeAtomic } from './files.mjs';

export const BASES = ['dark', 'light'];
const LIMIT = 16 * 1024; // Orca 的上限

/** 插件的两个文件。它只会一件事：把递过来的颜色交给 appearance.apply。 */
export function pluginFiles() {
  return {
    'orca-plugin.json': `${JSON.stringify({
      manifestVersion: 2, execution: 'trusted-worker', id: SLUG, name: TITLE.en, version: VERSION,
      description: `Applies the colors of the current ${TITLE.en} skin to Orca and its terminals. It does nothing else.`,
      engines: { orca: '>=1.4.251' }, pluginApi: 1, main: 'main.mjs',
      contributes: { commands: [{ id: 'apply', title: `${TITLE.en}: apply skin colors` }] },
      capabilities: [{ kind: 'appearance:write' }],
    }, null, 2)}\n`,
    'main.mjs': `// ${TITLE.zh}的配色插件：把递过来的颜色交给 Orca，别的什么都不做。
export default function activate(orca) {
  orca.commands.register('apply', async (colors) => {
    if (typeof colors?.app !== 'string' || typeof colors?.terminal !== 'string') return 'Switch skins to use this.';
    const { revision } = await orca.host.call('appearance.read', {});
    return orca.host.call('appearance.apply', { expectedRevision: revision, app: colors.app, terminal: colors.terminal });
  });
}
`,
  };
}

export function writePlugin(dir) {
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  for (const [name, text] of Object.entries(pluginFiles())) writeAtomic(path.join(dir, name), text);
  return dir;
}

/** 一套皮肤的 Orca 主题：{ dark: { app, terminal, key }, light }。没有就是 null，写坏了把原因放进 notes。 */
export function readTheme(dir, notes = []) {
  const theme = {};
  for (const base of BASES) {
    const files = ['app', 'terminal'].map((kind) => path.join(dir, 'orca', `${kind}-${base}.json`));
    const there = files.filter((file) => fs.existsSync(file));
    if (!there.length) continue;
    try {
      if (there.length < 2) throw new Error(`少了 ${path.basename(files.find((file) => !there.includes(file)))}，应用和终端要成对`);
      const [app, terminal] = files.map((file) => {
        const text = JSON.stringify(JSON.parse(fs.readFileSync(file, 'utf8')));
        if (Buffer.byteLength(text) > LIMIT) throw new Error(`${path.basename(file)} 超过 16 KB`);
        return text;
      });
      if (JSON.parse(app).base !== base) throw new Error(`app-${base}.json 里的 base 要写 ${base}`);
      if (JSON.parse(terminal).mode !== base) throw new Error(`terminal-${base}.json 里的 mode 要写 ${base}`);
      theme[base] = { app, terminal, key: createHash('sha256').update(app).update(terminal).digest('hex').slice(0, 16) };
    } catch (error) {
      notes.push(`Orca 主题（${base === 'dark' ? '深色' : '浅色'}）用不了：${error.message}`);
    }
  }
  return Object.keys(theme).length ? theme : null;
}

const SLOTS = ['pluginAppTheme', 'editorTheme', 'terminalTheme']; // 每个都分 Dark 和 Light
const COLORS = { dark: 'terminalColorOverrides', light: 'terminalColorOverridesLight' };
const upper = (base) => (base === 'dark' ? 'Dark' : 'Light');
const empty = (value) => value === null || value === undefined || (typeof value === 'object' && !Object.keys(value).length);
/** 这个值是不是我们换上去的。 */
const ours = (value, plugin) => typeof value === 'string' && Boolean(plugin) && value.startsWith(`plugin:${plugin}/`);

/** 要替用户记住的几样。 */
export const KEPT = ['theme', 'terminalUseSeparateLightTheme', ...Object.values(COLORS), ...SLOTS.flatMap((slot) => BASES.map((base) => slot + upper(base)))];

/** 记下（或补记）用户自己的选择：现在这一处是我们换的，就留着原来记的；不是，说明是用户选的，记新的。 */
export function remember(saved, now, plugin) {
  const next = { ...saved };
  for (const slot of SLOTS) for (const base of BASES) {
    const name = slot + upper(base);
    if (!ours(now[name], plugin)) next[name] = now[name] ?? null;
  }
  for (const [base, name] of Object.entries(COLORS)) {
    // 我们换上以后 Orca 会清掉这一项；空着又已经记过，就是被清掉的，别把记着的冲掉。
    if (!empty(now[name]) || !Object.hasOwn(next, name) || !ours(now[`terminalTheme${upper(base)}`], plugin)) next[name] = now[name] ?? null;
  }
  next.theme = now.theme;
  next.terminalUseSeparateLightTheme = now.terminalUseSeparateLightTheme ?? null;
  return next;
}

/** 还原要改哪几项。只还我们换掉的；用户后来自己选的不动。bases 是要还哪几种深浅。 */
export function undo(saved, now, plugin, bases = BASES) {
  if (!saved) return {};
  const patch = {};
  for (const base of bases) {
    for (const slot of SLOTS) if (ours(now[slot + upper(base)], plugin)) patch[slot + upper(base)] = saved[slot + upper(base)] ?? null;
    const colors = COLORS[base];
    if (ours(now[`terminalTheme${upper(base)}`], plugin) && empty(now[colors]) && !empty(saved[colors])) patch[colors] = saved[colors];
  }
  const palettes = now.terminalPluginPalettes ?? [];
  const kept = palettes.filter((item) => !(ours(item?.id, plugin) && bases.some((base) => item.id.endsWith(base))));
  if (kept.length !== palettes.length) patch.terminalPluginPalettes = kept;
  return patch;
}

/**
 * 刚换完，把被顺带改掉的两项改回用户的：“跟随系统”，和终端要不要分深浅。
 * 只在它还是 Orca 顺带改成的那个值时才动；不是，说明用户就在这一刻自己改了，听他的。
 */
export function settle(saved, now, base) {
  const patch = {};
  if (saved.theme && saved.theme !== base && now.theme === base) patch.theme = saved.theme;
  if (saved.terminalUseSeparateLightTheme === false && now.terminalUseSeparateLightTheme === true) patch.terminalUseSeparateLightTheme = false;
  return patch;
}

/** 页面那头的几个方法，win 是连上的一个 Orca 窗口。 */
export const lookPage = (win) => ({
  read: () => win.call('look', 'read', [...KEPT, 'terminalPluginPalettes']),
  put: (patch) => win.call('look', 'put', patch),
  wear: (plugin, colors) => win.call('look', 'wear', plugin, colors),
  install: (dir, approval) => win.call('look', 'install', dir, approval ?? null),
  remove: (plugin) => win.call('look', 'remove', plugin),
});

/** 全部还原：颜色换回去，插件拆掉，账清掉。哪一步没成就停在那，账留着。 */
export async function takeOff(look, page, paths) {
  const { plugin } = look;
  const { changed } = await look.restore(page);
  if (plugin) {
    const reply = await page.remove(plugin);
    if (!reply?.ok && reply?.code !== 'plugin_not_found') return { ok: false, reason: `颜色已换回去，但插件没拆掉：${reply?.reason ?? '没有回话'}` };
  }
  look.forget();
  fs.rmSync(paths.plugin, { recursive: true, force: true });
  return { ok: true, changed };
}

/**
 * 主题这件事的账和动作。page 是页面那头的三个方法：
 *   read() → { scheme, settings }   wear(plugin, { app, terminal }) → { ok, reason }   put(设置补丁)
 */
export class Look {
  #file;
  #log;
  #state;
  #busy = Promise.resolve();

  constructor({ file, log = () => {} }) {
    this.#file = file;
    this.#log = log;
    this.#state = readState(file);
  }

  get plugin() { return this.#state.plugin; }
  get wearing() { return Object.keys(this.#state.applied).length > 0; }

  #save(patch) {
    this.#state = { ...this.#state, ...patch };
    fs.mkdirSync(path.dirname(this.#file), { recursive: true, mode: 0o700 });
    writeAtomic(this.#file, `${JSON.stringify({ version: 1, ...this.#state }, null, 2)}\n`);
  }

  setPlugin(plugin) { this.#save({ plugin }); }

  /** 一件一件来：换到一半又来一次，会把我们自己的颜色当成用户的记下来。 */
  #turn(fn) {
    const next = this.#busy.then(fn, fn);
    this.#busy = next.catch(() => {});
    return next;
  }

  /**
   * 让 Orca 穿上这套（theme 为 null 就换回用户原来的）。只换现在这种深浅，另一种等切过去再换，免得整个窗口闪一下。
   * @returns { changed, reason? }
   */
  wear(theme, page) {
    return this.#turn(async () => {
      const { plugin, applied } = this.#state;
      if (!plugin) return { changed: false, reason: '配色插件还没装' };
      let now = await page.read();
      if (this.#state.halfway) { // 上次换到一半断了：先把顺带改掉的两项改回去，不然会把它们当成用户自己选的
        await this.#finish(page, now.settings);
        now = await page.read();
      }
      const piece = theme?.[now.scheme];
      if (!piece) return this.#restore(page, now, theme ? [now.scheme] : BASES);
      if (applied[now.scheme] === piece.key) return { changed: false }; // 换过了。之后用户自己又选了别的，就随他
      // 先记、写稳，再动手。
      this.#save({ saved: remember(this.#state.saved, now.settings, plugin), halfway: now.scheme });
      const reply = await page.wear(plugin, { app: piece.app, terminal: piece.terminal });
      if (!reply?.ok) {
        this.#save({ halfway: null });
        return { changed: false, reason: reply?.reason ?? '没有回话' };
      }
      await this.#finish(page, (await page.read()).settings);
      this.#save({ applied: { ...this.#state.applied, [now.scheme]: piece.key } });
      return { changed: true };
    });
  }

  async #finish(page, settings) {
    const patch = settle(this.#state.saved, settings, this.#state.halfway);
    if (Object.keys(patch).length) await page.put(patch);
    this.#save({ halfway: null });
  }

  async #restore(page, now, bases) {
    if (this.#state.halfway) {
      await this.#finish(page, now.settings);
      now = await page.read();
    }
    const { saved, plugin, applied } = this.#state;
    // 换到一半断过的，账上可能没写“换过了”，所以看实际的设置，不只看账。
    if (!saved || !(bases.some((base) => applied[base]) || Object.keys(undo(saved, now.settings, plugin, bases)).length)) return { changed: false };
    const patch = undo(saved, now.settings, plugin, bases);
    if (Object.keys(patch).length && (await page.put(patch))?.seen === false) this.#log('Orca 的主题已经换回去了，但要刷新一次窗口才看得出');
    const left = Object.fromEntries(Object.entries(applied).filter(([base]) => !bases.includes(base)));
    this.#save({ applied: left, ...(Object.keys(left).length ? {} : { saved: null }) });
    return { changed: Object.keys(patch).length > 0 };
  }

  /** 换回用户原来的，账也清掉。 */
  restore(page) {
    return this.#turn(async () => this.#restore(page, await page.read(), BASES));
  }

  /** 插件也拿掉以后叫。 */
  forget() {
    this.#state = { plugin: null, saved: null, applied: {}, halfway: null };
    fs.rmSync(this.#file, { force: true });
  }
}

function readState(file) {
  try {
    const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (raw?.version === 1) return { plugin: typeof raw.plugin === 'string' ? raw.plugin : null, saved: raw.saved ?? null, applied: raw.applied ?? {}, halfway: BASES.includes(raw.halfway) ? raw.halfway : null };
  } catch {} // 没有就是还没动过
  return { plugin: null, saved: null, applied: {}, halfway: null };
}

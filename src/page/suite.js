// 把适配层、状态仓、调度器、天色和部件接到一起。后台只跟这里返回的几个方法打交道。
import { BINDING, CSS_PREFIX, DOM_ATTR, VERSION } from '../identity.mjs';
import { cleanSettings } from '../shared/settings-schema.mjs';
import { createAdapter } from './adapter/index.js';
import { createPanels } from './kernel/panels.js';
import { createParts } from './kernel/parts.js';
import { createScheduler } from './kernel/scheduler.js';
import { NEUTRAL, computeTokens, resolveSky } from './kernel/sky.js';
import { createStore } from './kernel/store.js';
import { parseRgb } from './kernel/color.js';
import { createSkins } from './skins.js';
import { createSpread } from './spread.js';

const CLOCK_MS = 60_000;
const SAVE_MS = 8000; // 改设置后这么久没有回音，就当后台不在了

/** 旧版外观还在同一个窗口里就让开，两套不同时出现。看它的卸载函数：卸掉时会删。它还有个 __orcaPrismI18n，卸掉以后也一直在，不能认。 */
const legacyPresent = (win) => typeof win.__orcaPrismTeardown === 'function';

export function createSuite(win, build) {
  const doc = win.document;
  /** @returns 送出去了没有。“只注入一次”时没有后台可说话。 */
  const tell = (message) => { try { win[BINDING](JSON.stringify(message)); return true; } catch { return false; } };

  const store = createStore({
    agents: { working: 0, waiting: 0, list: [], known: false }, quota: { list: [], pages: [], known: false },
    settings: null, saved: { ok: true, reason: null }, sky: null, motion: 'lively', language: 'zh', skins: { current: null, error: null, list: [] },
    window: { focused: doc.hasFocus(), visible: !doc.hidden }, panel: null, minute: Math.floor(Date.now() / 60_000),
  });
  const tokens = new win.CSSStyleSheet();
  const orcaFix = new win.CSSStyleSheet();
  const base = new win.CSSStyleSheet();
  const still = win.matchMedia('(prefers-reduced-motion: reduce)');
  let skin = null;   // 现在这套；没有就用中性的种子，只给自带画法用
  let values = {};   // 算好的设计变量
  let clock = 0;
  let stopped = false;
  let fixedLayer = null;
  let openChats = [];
  let saving = 0;

  const spread = createSpread({
    win,
    calm: () => store.get('motion') === 'still',
    onSight: () => { if (!stopped) adapter.rescan(); }, // 又看得见谁挡着谁了，发送键点不点得到再核一遍
    // 从发送键漫开；没有发送键（等批准时）就从输入框或窗口下沿的中间。
    origin() {
      const at = openChats.map((chat) => chat.geometry(true)).sort((a, b) => Boolean(b.send) - Boolean(a.send))[0];
      const box = at?.send ?? at?.frame;
      return box ? { x: box.left + box.width / 2, y: box.top + box.height / 2 } : { x: win.innerWidth / 2, y: win.innerHeight };
    },
  });

  const scheduler = createScheduler({ win, onError: (owner, step, error) => parts.failed(owner, step, error) });
  const adapter = createAdapter({
    win,
    onPlaces: (chats) => {
      openChats = chats;
      const main = chats.reduce((best, chat) => (!best || chat.area() > best.area() ? chat : best), null);
      paint();
      parts.setPlaces([
        ...chats.map((chat) => ({
          key: keyOf(chat), scope: 'chat', chat, store: chat.store,
          // 整个窗口底下只有一份：几个对话并排时给最大的那个，别的只铺自己那一块。
          slot: (name) => (name !== 'backdrop' ? chat.slot(name) : chat === main ? windowSlot('backdrop') : chat.slot('under')),
          geometry: (name) => chat.geometry(name === 'backdrop' && chat === main),
        })),
        { key: 'window', scope: 'window', chat: null, store: null, slot: windowSlot, geometry: () => ({ pane: { width: win.innerWidth, height: win.innerHeight }, frame: null, send: null, entry: adapter.entry(), kind: 'window' }) },
      ]);
      panels.check(chats);
    },
    onChange: (chat, keys) => {
      parts.changed(keys, chat);
      if (keys.includes('moment')) tell({ type: 'hint' }); // 有人开工或收工了，让后台马上去数一遍
    },
    onMove: (chat) => parts.moved(chat), // chat 为 null 是整个窗口的：大小变了，或顶栏空出来的地方变了
    language: () => store.get('language'),
    onFeedState: () => tell({ type: 'hint' }),
    onColors: () => repaint(),
    onTrouble: (message) => tell({ type: 'part-log', part: 'send', message }),
    blind: () => spread.blind,
    pinned: () => store.get('panel') === 'settings',
  });
  const parts = createParts({
    win, scheduler, windowStore: store, baseSheet: base, adapter, tokens: () => values,
    language: () => store.get('language'),
    changeSetting,
    refreshQuota: () => tell({ type: 'refresh-quota' }),
    panels: () => panels,
    report: tell,
  });
  const panels = createPanels({
    win, scheduler,
    partOf: (name, chat) => parts.panel(name, chat),
    onChange: (before, after) => {
      change({ minute: Math.floor(Date.now() / 60_000) });
      if (after?.name === 'settings') tell({ type: 'warm' }); // 多半要换皮肤，让配色插件先醒过来
      for (const item of [before, after]) {
        if (!item) continue;
        const name = item === after ? after.name : null;
        if (item === before && after && before.chat === after.chat) continue; // 同一处换一个，只通知一次
        if (item.chat) item.chat.store.set({ panel: name });
        else change({ panel: name });
      }
      if (before?.name === 'settings') adapter.rescan(); // 开着时入口不变宽、不搬回来，关了再从头看
    },
    focusInput: (chat) => adapter.actions(chat).focusInput(),
  });

  /** 改设置要后台存。等不到回音，就在设置面板里说没存住。 */
  function changeSetting(key, value) {
    win.clearTimeout(saving);
    const sent = tell({ type: 'set', key, value });
    if (sent) saving = win.setTimeout(() => change({ saved: { ok: false, reason: 'gone' } }), SAVE_MS);
    else change({ saved: { ok: false, reason: 'gone' } });
  }

  const keys = new WeakMap();
  let nextKey = 1;
  function keyOf(chat) {
    if (!keys.has(chat)) keys.set(chat, `chat-${nextKey++}`);
    return keys.get(chat);
  }

  function windowSlot(name) {
    if (!fixedLayer?.isConnected) {
      fixedLayer = doc.createElement('div');
      fixedLayer.setAttribute(DOM_ATTR, 'window');
      fixedLayer.style.cssText = 'display:contents;'; // 它自己不能成层，不然里面写多高的 z-index 都只在它这一层里算
      for (const [slot, z] of [['backdrop', -1], ['window', 40], ['overlay', 2147483000]]) {
        const box = doc.createElement('div');
        box.setAttribute(DOM_ATTR, slot);
        box.style.cssText = `position:fixed;inset:0;pointer-events:none;z-index:${z};`;
        fixedLayer.append(box);
      }
      doc.body.append(fixedLayer);
    }
    return fixedLayer.querySelector(`[${DOM_ATTR}="${name}"]`);
  }

  let painted = '';
  let ground = null;
  let groundStale = true; // 读底色要让浏览器算一次样式，只在可能变了的时候读
  /** 天色、深浅、动静或底色变了，才重算一遍颜色。 */
  function paint() {
    const settings = store.get('settings');
    if (!settings || stopped) return;
    const sky = resolveSky(settings.sky, adapter.scheme(), new Date());
    const motion = still.matches ? 'still' : settings.motion;
    if (groundStale) {
      ground = adapter.ground();
      groundStale = ground === null;
    }
    const key = JSON.stringify([skin?.build, sky, motion, ground]);
    if (key !== painted) {
      painted = key;
      values = Object.freeze(computeTokens(skin?.skies ?? NEUTRAL, sky, { motion, ground: parseRgb(ground), vars: skin?.vars }));
      tokens.replaceSync(`:root { ${Object.entries(values).map(([name, value]) => `${CSS_PREFIX}${name}: ${value};`).join(' ')} }`);
      // 部件住在 Shadow DOM 里，在里面直接写 var(--ink) 这样的短名字就行。
      const short = Object.keys(values).map((name) => `--${name}: var(${CSS_PREFIX}${name});`).join(' ');
      // 顶栏是拖窗口的地方。no-drag 要加 !important，否则皮肤的 all: unset 会把它清掉，系统就把点击当成拖窗口。
      // 入口退到状态栏时，向上展开的设置面板可能盖到顶栏，只在打开时把面板空白也算进去。
      base.replaceSync(`:host { all: initial; font-family: inherit; color: var(--ink); font-size: var(--text-2); ${short} }
        *, *::before, *::after { box-sizing: border-box !important; }
        [hidden] { display: none !important; }
        button, input, [data-pick],
        :host([${DOM_ATTR}="settings"]) [aria-expanded=true] ~ [role=dialog] { -webkit-app-region: no-drag !important; }`);
      parts.recolor();
    }
    change({ sky, motion });
  }

  function change(patch) {
    const changed = store.set(patch);
    if (changed.length) parts.changed(changed);
    return changed;
  }

  function speak() {
    const choice = store.get('settings')?.language ?? 'auto';
    change({ language: choice === 'auto' ? (/^zh\b/i.test(adapter.language() ?? '') ? 'zh' : 'en') : choice });
  }

  function noticeWindow() {
    const focused = doc.hasFocus() && !doc.hidden;
    change({ window: { focused, visible: !doc.hidden } });
    parts.setFocused(focused, !doc.hidden);
    tell({ type: 'window', focused, visible: !doc.hidden });
    if (focused) {
      change({ minute: Math.floor(Date.now() / 60_000) });
      repaint();
    }
  }

  function repaint() {
    groundStale = true;
    paint();
  }

  const skins = createSkins({
    win,
    late: (name) => parts.arrived(name),
    async spread(change, { first }) {
      await adapter.curtain.ready(); // Orca 自己的颜色也在换的话，等它到了一起露出来
      if (stopped) return change();
      return first ? change() : spread.run(change); // 刚打开窗口时没有旧样子可漫
    },
    // 颜色、旧画法、新画法在同一口气里换完，浏览器来不及画出中间状态。
    swap: (next) => {
      skin = next;
      adapter.curtain.drop();
      paint();
      const error = parts.useSkin(next);
      // 藏 Orca 底色这些要等大家都说完才改（微任务），改完再按新的底色核一遍字的对比度，都赶在画出来之前。
      win.queueMicrotask(repaint);
      return error;
    },
  });

  // 深浅、语言写在 <html> 上，变了就重算。
  let scheme = null;
  const rootWatch = new win.MutationObserver(() => {
    repaint();
    speak();
    if (scheme !== adapter.scheme()) { scheme = adapter.scheme(); tell({ type: 'scheme' }); } // 另一种深浅的 Orca 颜色，切过来才换
  });

  function begin() {
    if (stopped) return;
    orcaFix.replaceSync(adapter.css);
    doc.adoptedStyleSheets = [...doc.adoptedStyleSheets, tokens, orcaFix, spread.sheet, adapter.curtain.sheet];
    scheme = adapter.scheme();
    rootWatch.observe(doc.documentElement, { attributes: true, attributeFilter: ['class', 'lang'] });
    win.addEventListener('focus', noticeWindow);
    win.addEventListener('blur', noticeWindow);
    doc.addEventListener('visibilitychange', noticeWindow);
    still.addEventListener('change', paint);
    // 一分钟看一眼钟：跟着钟点走的颜色、“几分钟后重置”这类字。没人看着时不看。
    clock = win.setInterval(() => {
      if (!doc.hasFocus()) return;
      if (store.get('settings')?.sky === 'clock') paint();
      change({ minute: Math.floor(Date.now() / 60_000) });
    }, CLOCK_MS);
    parts.setFocused(doc.hasFocus() && !doc.hidden, !doc.hidden);
    adapter.start();
    tell({ type: 'hello', info: api.info() });
  }

  /** 后台每次来都看一眼旧版在不在：它走了就出来，不用刷新窗口。 */
  const makeWay = () => parts.setActive(!legacyPresent(win));

  const api = {
    build,
    info: () => ({ version: VERSION, build, focused: doc.hasFocus(), visible: !doc.hidden, legacy: legacyPresent(win), parts: parts.list() }),
    /** 后台推来的设置和数据，走同一个口。 */
    receive({ settings, agents, quota, skins: catalog, saved } = {}) {
      makeWay();
      if (saved) win.clearTimeout(saving);
      change({ ...(agents ? { agents } : {}), ...(quota ? { quota } : {}), ...(catalog ? { skins: catalog } : {}), ...(saved ? { saved } : {}) });
      if (settings) {
        // 先把颜色和语言备好再通知部件，它们挂载时看到的就是对的。
        const changed = store.set({ settings: cleanSettings(settings) });
        paint();
        speak();
        if (changed.length) parts.changed(changed);
      }
      return api.info();
    },
    stageSkin: skins.stageSkin,
    stageDraw: skins.stageDraw,
    stageAsset: skins.stageAsset,
    useSkin: skins.use,
    register: (def) => parts.register(def),
    // 数据没变后台就不推，只有取数是每几秒必来一次的。
    collect: (what) => { makeWay(); return adapter.collect(what); },
    refreshLimits: adapter.refreshLimits,
    look: (name, ...args) => adapter.look[name](...args),
    /** 后台要换 Orca 的颜色了：先别露出来，等皮肤一起。 */
    holdColors: () => adapter.curtain.hold(),
    colorsSettled: (changed) => adapter.curtain.settled(changed),
    dropColors: () => adapter.curtain.drop(),
    check: adapter.check,
    /** 给测试和自检看的数：画了几帧、现在有没有在转。 */
    stats: () => ({ ...scheduler.stats, running: scheduler.running, spreading: spread.moving, skin: skin?.id ?? null, skinBuild: skin?.build ?? null, parts: parts.list(), state: store.all(), chats: openChats.map((chat) => ({ ...chat.store.all(), feed: chat.feedState, place: chat.geometry() })), entry: adapter.entry() }),
    destroy() {
      if (stopped) return;
      stopped = true;
      panels.destroy();
      win.clearTimeout(saving);
      spread.destroy();
      adapter.curtain.drop();
      parts.destroy();
      skins.destroy();
      scheduler.destroy();
      adapter.stop();
      rootWatch.disconnect();
      win.clearInterval(clock);
      win.removeEventListener('focus', noticeWindow);
      win.removeEventListener('blur', noticeWindow);
      doc.removeEventListener('visibilitychange', noticeWindow);
      still.removeEventListener('change', paint);
      doc.removeEventListener('DOMContentLoaded', begin);
      doc.adoptedStyleSheets = doc.adoptedStyleSheets.filter((sheet) => ![tokens, orcaFix, spread.sheet, adapter.curtain.sheet].includes(sheet));
      fixedLayer?.remove();
    },
  };

  if (doc.body) begin();
  else doc.addEventListener('DOMContentLoaded', begin, { once: true });
  return api;
}

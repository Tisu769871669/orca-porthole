// 适配层：唯一知道 Orca 页面长什么样的地方。状态从这里进来，动作从这里出去。
import { CSS_PREFIX, DOM_ATTR } from '../../identity.mjs';
import { ANCHORS, WINDOW_BACKS, checkAnchors, find } from './anchors.js';
import { createActions } from './actions.js';
import { createCurtain } from './curtain.js';
import { createCollector } from './collect.js';
import { createLook } from './look.js';
import { createOrcaApi } from './orca-api.js';
import { createEntrySpot } from './entry.js';
import { watchChats } from './chats.js';

const HIDE = `${DOM_ATTR}-hide`;
const on = (name, selector) => `[${HIDE}~="${name}"] ${selector}`;

// 部件用 ctx.hide('…') 藏掉 Orca 自己的几样东西。只改颜色和可见，不动大小和位置，点击、焦点照旧。
export const HIDEABLE = {
  'chat-back': `${on('chat-back', ANCHORS.transcript.css)} { background-color: transparent !important; }`,
  // 等批准时输入框换成卡片，卡片外面另有一层底色
  'input-back': `${on('input-back', ':is([data-composer-field], [data-native-chat-dock] [class~="bg-chat-pane"])')} { background-color: transparent !important; }`,
  'input-frame': `${on('input-frame', ANCHORS.card.css)} { border-color: transparent !important; background-color: transparent !important; box-shadow: none !important; }`,
  'send-face': `${on('send-face', ANCHORS.primary.css)} { background-color: transparent !important; border-color: transparent !important; color: transparent !important; box-shadow: none !important; }`,
  'model-button': `${on('model-button', '[data-composer-control="model"]')} { visibility: hidden !important; }`,
  'usage-ring': `${on('usage-ring', '[data-composer-control="context"]')} { visibility: hidden !important; }`,
};

// 挪发送键。输入框自己有 contain: paint，会把挪出去的切掉，换成 layout：只是不切，别的（里面的东西照它定位、单独成层）都和原来一样。
// 原来的位置收掉，不挡着邻居。
const bent = (selector) => `[${DOM_ATTR}-bend] ${selector}`;
const BENDING = [
  `${bent(ANCHORS.card.css)} { contain: layout !important; }`,
  `${bent(ANCHORS.primary.css)} { translate: var(${CSS_PREFIX}send-x) var(${CSS_PREFIX}send-y); }`,
  `${bent(ANCHORS.sendSpot.css)} { margin-left: var(${CSS_PREFIX}send-room); pointer-events: none; }`,
  `${bent(`${ANCHORS.sendSpot.css} button:enabled`)} { pointer-events: auto; }`,
  `[${DOM_ATTR}-bend~="inset"] :is(${ANCHORS.editor.css}) { padding-right: var(${CSS_PREFIX}inset) !important; }`,
  `[${DOM_ATTR}-probe] ${ANCHORS.primary.css} { pointer-events: auto !important; }`,
];

// 这一样不在对话里，记号写在 <html> 上。
const WIDE = {
  'window-back': [
    `${on('window-back', `:is(${WINDOW_BACKS.join(', ')})`)} { background-color: transparent !important; }`,
    // 内容区外面那圈细线。收起侧栏以后，内容区的底色改由它的 ::before 来垫，细线改由 ::after 来画。
    `${on('window-back', ANCHORS.shell.css)} { border-color: transparent !important; }`,
    `${['::before', '::after'].map((side) => on('window-back', ANCHORS.shell.css + side)).join(', ')} { background-color: transparent !important; border-color: transparent !important; box-shadow: none !important; }`,
    // 最左边那条图标栏可以设成自动收起：躲着时影子会漏进窗口，滑出来时盖在内容上，自己得有底色。一直露着的不归这两条管。
    `${on('window-back', `${ANCHORS.rail.css}[class*="translate-x"]`)} { background-color: var(--worktree-sidebar) !important; }`,
    `${on('window-back', `${ANCHORS.rail.css}[class*="-translate-x"]`)} { box-shadow: none !important; }`,
    // 侧栏里吸在顶上的分组名原来靠底色挡住底下滚过去的行。底色没了，真吸住时才糊一层，边上渐隐；
    // 没吸住时什么都不加，不然底下的画会被糊出一个方块，画在动时每一帧还要重新糊。
    // 糊 8 就够，别加大：没显卡的机器上，Orca 里糊得越开这一条越透明，底下清清楚楚的字反而漏上来（14 时看得见）。
    `${on('window-back', ANCHORS.group.css)} { container-type: scroll-state; }`,
    `@container scroll-state(stuck: top) { ${on('window-back', `${ANCHORS.group.css}::before`)} {
      content: ""; position: absolute; inset: 0 0 -10px; z-index: -1; pointer-events: none; backdrop-filter: blur(8px);
      mask: linear-gradient(#000 65%, transparent), linear-gradient(90deg, transparent, #000 10px calc(100% - 10px), transparent); mask-composite: intersect; } }`,
  ].join('\n'),
};

export function createAdapter({ win, language, blind, pinned, onPlaces, onChange, onMove, onFeedState, onColors, onTrouble = () => {} }) {
  const orca = createOrcaApi(win);
  const collector = createCollector({ win, orca });
  const spot = createEntrySpot({ win, pinned, onMove: () => onMove(null) });
  const look = createLook({ win });
  const size = () => `${win.innerWidth}×${win.innerHeight}`;
  let measured = size();
  let unhear = null;
  let settling = 0;
  const wideHidden = new Map(); // 谁要藏整个窗口的哪几样
  let wideSet = false;
  function applyWide() {
    if (wideSet) return;
    wideSet = true;
    // 换皮肤时旧的先还、新的再要，等都说完再改一次，侧栏才不会闪。
    win.queueMicrotask(() => {
      wideSet = false;
      const root = win.document.documentElement;
      const names = [...new Set([...wideHidden.values()].flat())].join(' ');
      if (names) root.setAttribute(HIDE, names);
      else root.removeAttribute(HIDE);
    });
  }
  let recent = null; // 最近用过的那个对话，整窗口的部件默认对它操作
  const watcher = watchChats({
    win, orca, blind, onMove, onTrouble, onState: onFeedState,
    onChange(chat, keys) {
      if (keys.includes('moment')) collector.hurry();
      onChange(chat, keys);
    },
    onScan: () => {
      spot.notice();
      if (measured === size()) return;
      measured = size();
      onMove(null);
    },
    onPlaces: (chats) => {
      if (!chats.includes(recent)) recent = chats.find((chat) => chat.root.contains(win.document.activeElement)) ?? chats[0] ?? null;
      onPlaces(chats);
    },
  });
  const noteFocus = (event) => {
    const root = event.target?.closest?.(ANCHORS.root.css);
    const chat = root && watcher.all().find((item) => item.root === root);
    if (chat) recent = chat;
  };
  const actions = createActions({ win, orca, language, chatNow: () => recent, homeOf: collector.homeOf });
  return {
    // 让对话区自成一层，垫在下面的画才不会漏到它的底色后头去。
    css: [
      `[${DOM_ATTR}-chat] { isolation: isolate; }`,
      `[${DOM_ATTR}-chat] ${ANCHORS.dock.css} { margin-top: var(${CSS_PREFIX}headroom, 0px); }`,
      ...BENDING,
      ...Object.values(HIDEABLE), ...Object.values(WIDE),
    ].join('\n'),
    actions,
    entry: spot.get,
    /** 过一会儿重新看一遍页面。 */
    rescan: () => watcher.look(),
    hide(chat, owner, names) {
      const known = { ...HIDEABLE, ...WIDE };
      const wrong = names.filter((name) => !Object.hasOwn(known, name));
      if (wrong.length) throw new Error(`hide 不认识 ${wrong.join('、')}，可用的有 ${Object.keys(known).join('、')}`);
      if (!chat) throw new Error('只有挂在对话上的部件才能用 hide');
      const wide = names.filter((name) => Object.hasOwn(WIDE, name));
      const undo = chat.hide(owner, names.filter((name) => !wide.includes(name)));
      if (!wide.length) return undo;
      const mark = Symbol(names.join());
      wideHidden.set(mark, wide);
      applyWide();
      return () => { undo(); wideHidden.delete(mark); applyWide(); };
    },
    bend(chat, owner, how) {
      if (!chat) throw new Error('只有挂在对话上的部件才能用 bend');
      return chat.bend(owner, how);
    },
    headroom(chat, owner, height) {
      if (!chat) throw new Error('只有挂在对话上的部件才能用 headroom');
      return chat.headroom(owner, height);
    },
    collect: collector.collect,
    refreshLimits: orca.refreshLimits,
    look,
    curtain: createCurtain({ win }),
    check: async () => [...checkAnchors(win, watcher.all().filter((chat) => chat.visible)), await look.check()],
    /** Orca 现在是深色还是浅色，以及对话区的底色。 */
    scheme() {
      const root = win.document.documentElement;
      return root.classList.contains('dark') ? 'dark' : 'light';
    },
    ground() {
      const root = watcher.all().find((chat) => chat.visible)?.root;
      const card = root && find(root, 'card');
      return card ? win.getComputedStyle(root).backgroundColor : null;
    },
    /** 界面语言：Orca 从 1.4.319 起写在 <html lang> 上。 */
    language: () => win.document.documentElement.lang || win.navigator.language,
    start() {
      win.document.addEventListener('focusin', noteFocus, true);
      spot.start();
      watcher.start();
      // Orca 换了主题，对话区的底色跟着变，我们的字要重新算一遍对比度。它画好要一点时间。
      unhear = win.api?.settings?.onChanged?.(() => { win.clearTimeout(settling); settling = win.setTimeout(onColors, 200); }) ?? null;
    },
    stop() {
      win.document.removeEventListener('focusin', noteFocus, true);
      spot.stop();
      watcher.stop();
      wideHidden.clear();
      win.document.documentElement.removeAttribute(HIDE);
      win.clearTimeout(settling);
      if (typeof unhear === 'function') unhear();
    },
  };
}

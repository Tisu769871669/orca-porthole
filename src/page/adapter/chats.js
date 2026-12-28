// 盯着页面上的对话：有几个、各是哪个会话、输入框在哪、发送键在哪，并给部件准备好挂载的盒子。
//
// 盒子挂在对话的最外层，用绝对定位对齐输入框，不塞进输入框或工具栏里面：
// Orca 盯着工具栏里的一切变动来重排按钮，往里塞东西会让它反复重算。
// 一前一后两层：front 盖在内容上面，back 垫在内容下面（文字、按钮都在它前头）。
import { CSS_PREFIX, DOM_ATTR } from '../../identity.mjs';
import { ANCHORS, find } from './anchors.js';
import { createStore, same } from '../kernel/store.js';
import { DONE_FOR_MS, nextMoment } from '../../shared/moment.mjs';
import { createFeeds } from './feeds.js';

const SESSION_PREFIX = 'agent-session:';
const SCAN_GAP_MS = 120;
const SETTLE_MS = 3000;
const LEAST_WRITE = 160;  // 给发送键让出一块以后，一行至少还剩这么宽能打字，不然不挪
const SETTLED_MS = 260;   // 画面停下来这么久再核一遍发送键：有的菜单先冒出来、动完才盖住它
const LEAST_ROOM = 72; // 工具栏里空得比这还少，就不放读数条，留着 Orca 自己的按钮

// 部件能藏掉的 Orca 按钮，名字和 adapter/index.js 的 HIDEABLE 对得上。
const COVERED = { 'model-button': '[data-composer-control="model"]', 'usage-ring': '[data-composer-control="context"]' };

const shown = (element) => element.isConnected && element.getClientRects().length > 0;

function createChat({ win, feeds, root, blind, onChange, onMove, onState, onTrouble, soon }) {
  const doc = win.document;
  const store = createStore({
    chat: null, moment: { name: 'idle', since: Date.now(), ask: null, tool: null },
    input: { button: 'none', frame: 'none' }, context: null, speed: null, cache: null, options: null, link: null, panel: null,
  });
  const make = (name, css) => {
    const node = doc.createElement('div');
    node.setAttribute(DOM_ATTR, name);
    node.style.cssText = `position:absolute;pointer-events:none;${css}`;
    return node;
  };
  const front = make('front', 'inset:0;z-index:2;');
  const back = make('back', 'inset:0;z-index:-1;');
  const boxes = {
    under: make('under', 'inset:0;'), pane: make('pane', 'inset:0;'), frame: make('frame', 'display:none;'),
    tools: make('tools', 'display:none;'), send: make('send', 'display:none;'), above: make('above', 'display:none;height:0;'), below: make('below', 'display:none;'),
  };
  back.append(boxes.under);
  front.append(boxes.frame, boxes.above, boxes.below, boxes.tools, boxes.send, boxes.pane); // pane 在最上面：面板开着时要盖得住发送键

  let scopeKey = null;
  let line = null;     // 在听的那条流
  let live = {};       // 会话流给的事实
  let usagePercent = null;
  let doneTimer = 0;
  let busySince = null; // 画面从什么时候开始忙
  let idleSince = 0;    // 画面从什么时候开始闲
  let settleTimer = 0;
  let watched = [];
  let labelled = null; // 盯着的那个模型按钮
  let labelTimer = 0;
  const hidden = new Map(); // 部件实例 → 它要藏的几样

  const chat = { root, store, sessionId: null, feed: null, feedState: '', visible: true };
  let geometry = { pane: { width: 0, height: 0 }, frame: null, tools: null, send: null, home: null, bent: false, kind: 'none', at: { left: 0, top: 0 } };

  store.watch((keys) => onChange(chat, keys));

  // 大小一变马上对齐；切走的标签页大小会变成 0，也靠它发现。
  const resize = new win.ResizeObserver(() => {
    if (shown(root) !== chat.visible) soon();
    else if (chat.visible) place();
  });

  // 工具栏左右各一堆按钮，中间空着的归我们。我们藏掉的那几个，位置也算空着的。
  function room(bar, send) {
    const names = hiddenNames();
    const [left, right] = [bar?.firstElementChild, bar?.lastElementChild];
    if (!left || left === right) return null;
    const edges = (side) => [...side.querySelectorAll('button')]
      .filter((node) => !(bent && node === send)) // 挪走了，不在这一排里
      .filter((node) => !names.some((name) => node.closest(COVERED[name] ?? ':not(*)')))
      .map((node) => node.getBoundingClientRect()).filter((box) => box.width && box.height);
    const from = Math.max(bar.getBoundingClientRect().left, ...edges(left).map((box) => box.right)) + 8;
    const to = Math.min(...edges(right).map((box) => box.left)) - 8;
    const { top, height } = bar.getBoundingClientRect();
    return Number.isFinite(to) && to - from >= LEAST_ROOM ? { left: from, top, width: to - from, height } : null;
  }

  /** 量一遍位置，把盒子对齐过去。坐标都相对对话区的左上角。 */
  function place() {
    const prompt = find(root, 'approval') ?? find(root, 'question');
    const frame = prompt ?? find(root, 'card');
    const button = prompt ? null : find(root, 'primary');
    settleBend(button);
    const bar = prompt ? null : find(root, 'tools');
    // Orca 会在输入框头上挂提示（正在重新连接、额度用完这些）。连它一起算输入框，画就让到它上面，不压着字。
    const notices = prompt || !frame ? null : find(root, 'notices');
    const base = root.getBoundingClientRect();
    const box = (element) => {
      const rect = element?.getBoundingClientRect?.() ?? element;
      return rect?.width && rect.height ? { left: snap(rect.left - base.left), top: snap(rect.top - base.top), width: snap(rect.width), height: snap(rect.height) } : null;
    };
    const next = { pane: { width: snap(base.width), height: snap(base.height) }, frame: box(notices ? around(notices, frame) : frame), tools: box(room(bar, button)), send: box(button), home: null, bent: Boolean(button && bent), kind: frame ? prompt ? 'prompt' : 'input' : 'none', at: { left: snap(base.left), top: snap(base.top) } };
    // home 是发送键原来的位置。画法照它算要挪多少，照 send 算会越挪越远。
    if (next.send) next.home = bent ? { ...next.send, left: snap(next.send.left - bent.x), top: snap(next.send.top - bent.y) } : next.send;
    // 只在盯的东西换了以后才重新登记，不然每次登记都会再触发一次。
    const watch = [root, frame, notices, frame?.closest('[data-composer-field]') ?? frame?.parentElement, button, bar?.firstElementChild, bar?.lastElementChild].filter(Boolean);
    if (watch.length !== watched.length || watch.some((element, i) => element !== watched[i])) {
      resize.disconnect();
      watch.forEach((element) => resize.observe(element));
      watched = watch;
    }
    if (same(next, geometry)) return;
    geometry = next;
    put(boxes.frame, next.frame);
    put(boxes.tools, next.tools);
    put(boxes.send, next.send);
    put(boxes.above, next.frame && { ...next.frame, height: 0 });
    put(boxes.below, next.frame && { ...next.frame, top: next.frame.top + next.frame.height, height: Math.max(0, next.pane.height - next.frame.top - next.frame.height) });
    onMove(chat);
  }

  const snap = (x) => Math.round(x * 10) / 10;

  function around(over, under) {
    const [a, b] = [over.getBoundingClientRect(), under.getBoundingClientRect()];
    return a.height && a.top < b.top ? { left: b.left, top: a.top, width: b.width, height: b.bottom - a.top } : b;
  }

  function put(element, box) {
    element.style.display = box ? '' : 'none';
    for (const [name, value] of Object.entries(box ?? {})) element.style[name] = `${value}px`;
  }

  function readButton() {
    const button = find(root, 'primary');
    if (!button) return 'none';
    if (find(root, 'stop')) return 'stop';
    return button.disabled ? 'off' : 'send';
  }

  /** 会话流知道的，部件用得上的那几样。没听过的是 null。 */
  const facts = ({ context = null, speed = null, cache = null, options = null }) => ({ context, speed, cache, options });

  function hangUp() {
    line?.close();
    line = null;
    Object.assign(chat, { feed: null, feedState: '' });
  }

  function follow(key) {
    hangUp();
    usagePercent = null;
    busySince = null;
    scopeKey = key;
    const sessionId = key?.startsWith(SESSION_PREFIX) ? key.slice(SESSION_PREFIX.length) : null;
    chat.sessionId = sessionId;
    // 看过的对话先摆上次的读数，接上再更新，不先空一下。
    live = sessionId ? feeds.recall(sessionId) : {};
    store.set({
      chat: { id: sessionId ?? key, kind: sessionId ? 'session' : 'terminal', host: live.host ?? null, agent: null },
      moment: { name: 'idle', since: Date.now(), ask: null, tool: null },
      link: null, ...facts(live),
    });
  }

  const LINKS = { live: 'live', opening: 'connecting', none: '服务端没有会话流', rest: '' };
  function noteLink() {
    const { link, why } = line.feed.progress();
    chat.feedState = LINKS[link] ?? `断开：${why}`;
    store.set({ link });
    onState(chat, chat.feedState);
  }

  function openFeed() {
    if (line || !chat.sessionId || !chat.visible) return;
    line = feeds.open(chat.sessionId, {
      agent: () => store.get('chat')?.agent ?? null,
      onChange: (patch) => {
        live = { ...live, ...patch };
        const keep = {};
        for (const name of ['context', 'speed', 'cache', 'options']) if (name in patch) keep[name] = patch[name];
        if ('host' in patch) keep.chat = { ...store.get('chat'), host: patch.host };
        store.set(keep);
        if ('link' in patch && line) noteLink();
        judge();
      },
    });
    chat.feed = line.feed;
    live = line.feed.now();
    store.set({ ...facts(live), chat: { ...store.get('chat'), host: live.host ?? null } });
    noteLink();
  }

  function judge() {
    const prompt = find(root, 'approval') ? 'approval' : find(root, 'question') ? 'question' : null;
    const before = store.get('moment');
    // 刚发出去、对方还没接到的那一小段，只有发送键先变成停止键，或者对话里多一行“正在发送给…”。
    const busy = root.getAttribute(ANCHORS.working.attr) === 'true' || (line !== null && Boolean(find(root, 'stop') ?? find(root, 'activity')));
    if (busy) { busySince ??= Date.now(); idleSince = 0; } else idleSince ||= Date.now();
    // 流里先知道结束、画面还没跟上时，以流为准，免得“做完”晚半拍；上一轮的结束不算。
    const ended = live.running === false && busySince !== null && live.endedAt >= busySince;
    // 画面闲了、流里却没说结束：多半是刚发出去、还在交接。先不下结论，等流开口，最多等三秒。
    const settling = !busy && !ended && chat.feedState === 'live' && busySince !== null && Date.now() - idleSince < SETTLE_MS;
    if (settling && !settleTimer) settleTimer = win.setTimeout(() => { settleTimer = 0; judge(); }, SETTLE_MS + 50);
    if (!busy && !settling) busySince = null;
    const moment = nextMoment(before, {
      prompt,
      settling,
      working: busy && !ended,
      writing: live.writing === true,
      // 会话流在，却没等到这一轮的结局：没开始成，不算做完。
      outcome: ended || before.name === 'done' ? live.outcome ?? null : chat.feedState === 'live' ? 'unknown' : null,
      tool: null,
    }, Date.now());
    if (moment !== before) store.set({ moment });
    if (moment.name === 'done' && !doneTimer) {
      doneTimer = win.setTimeout(() => { doneTimer = 0; judge(); }, DONE_FOR_MS + 50);
    }
  }

  function readUsage() {
    // 会话流没给用量时，用画面上那个圈的数字顶上。
    const value = Number.parseFloat(find(root, 'usage')?.getAttribute('data-native-chat-context-usage'));
    if (!Number.isFinite(value) || value === usagePercent) return;
    usagePercent = value;
    if (!live.context) store.set({ context: { used: null, size: null, percent: Math.round(value), estimated: true } });
  }

  function scan() {
    chat.visible = shown(root);
    if (!chat.visible) {
      hangUp();
      // 切走以后的变化要等切回来才看得到：那一刻的速率、“正在写”都别留着，不然它早就停笔了，这边还一直显示在写。
      live = { ...live, writing: false };
      const speed = store.get('speed');
      if (speed?.now) store.set({ speed: { ...speed, now: null } });
      return;
    }
    if (back.parentElement !== root) root.append(back);
    if (front.parentElement !== root) root.append(front);
    if (!root.hasAttribute(`${DOM_ATTR}-chat`)) root.setAttribute(`${DOM_ATTR}-chat`, '');
    // 等批准时输入框整个不在，会话号也跟着不见；沿用上一次的，直到出现新的。
    const scope = find(root, 'scope')?.getAttribute('data-native-chat-composer-scope');
    if (scope && scope !== scopeKey) follow(scope);
    if (!store.get('chat')) store.set({ chat: { id: null, kind: 'unknown', host: null, agent: null } });
    // 等批准时工具栏不在，认不出就沿用上一次的。
    const agent = find(root, 'agent')?.getAttribute('data-agent-icon');
    if (agent && agent !== store.get('chat').agent) store.set({ chat: { ...store.get('chat'), agent } });
    watchLabel();
    openFeed();
    place();
    store.set({ input: { button: readButton(), frame: geometry.kind } });
    readUsage();
    judge();
    applyHidden();
  }

  // 在 Orca 自己的菜单里换了模型或强度，会话流不会说，只有那个按钮上的字会变。
  const label = new win.MutationObserver(() => {
    win.clearTimeout(labelTimer);
    labelTimer = win.setTimeout(() => line?.feed.refreshOptions().catch(() => {}), 150);
  });
  function watchLabel() {
    const button = find(root, 'model');
    if (button === labelled) return;
    label.disconnect();
    labelled = button;
    if (button) label.observe(button, { attributes: true, attributeFilter: ['aria-label'], subtree: true, characterData: true, childList: true });
  }

  // 正文区让出多高，好让伙伴站在输入框上沿又不压着字。几个部件都要时，取最高的。
  const rooms = new Map();
  let roomSet = false;
  function setHeadroom() {
    if (roomSet) return;
    roomSet = true;
    // 换皮肤时旧的先还、新的再要。等都说完再一次改好，正文的滚动位置才不会跳。
    win.queueMicrotask(() => {
      roomSet = false;
      const most = Math.max(0, ...rooms.values());
      if (most) root.style.setProperty(`${CSS_PREFIX}headroom`, `${most}px`);
      else root.style.removeProperty(`${CSS_PREFIX}headroom`);
      if (!root.getAttribute('style')) root.removeAttribute('style');
    });
  }

  // 画法把发送键挪到别处（星在海平线上，罗盘、印在板边），输入的字右边给它让出一块。
  // 只是平移，点击、焦点、提示都还是 Orca 自己的。挪完要真的点得到，点不到就放回原位。
  const BEND = `${DOM_ATTR}-bend`;
  const bends = new Map(); // 部件实例 → { x, y, inset }
  let bent = null;         // 现在真的挪着的那份；没挪、放回了原位都是 null
  let bendSet = false;
  let bendNow = '';        // 页面上现在写着什么，一样就不重写
  let over = null;         // 上次查的时候，挡在键上面的是什么
  const blockers = new Set(); // 记过日志的，同一样东西只记一次

  function setBend() {
    if (bendSet) return;
    bendSet = true;
    win.queueMicrotask(() => { // 理由同上：换皮肤时旧的还、新的要，说完再改一次
      bendSet = false;
      if (chat.visible && root.isConnected) place();
      else if (!bends.size) writeBend(null);
    });
  }

  function writeBend(want) {
    const spot = want && find(root, 'sendSpot');
    if (want && !spot) return; // 批准卡片出来了，或 Orca 改了样子：没有键可挪
    const vars = { 'send-x': null, 'send-y': null, 'send-room': null, inset: null };
    if (want) {
      // 原来的位置收掉，右边那排按钮靠到头。收多宽按它实际占的算，加上和邻居的间距。
      const gap = Number.parseFloat(win.getComputedStyle(spot.parentElement).columnGap) || 0;
      Object.assign(vars, { 'send-x': `${want.x}px`, 'send-y': `${want.y}px`, 'send-room': `${snap(-spot.getBoundingClientRect().width - gap)}px`, inset: want.inset ? `${want.inset}px` : null });
    }
    const text = want ? JSON.stringify(vars) : '';
    if (text === bendNow) return;
    bendNow = text;
    for (const [name, value] of Object.entries(vars)) {
      if (value) root.style.setProperty(`${CSS_PREFIX}${name}`, value);
      else root.style.removeProperty(`${CSS_PREFIX}${name}`);
    }
    if (want) root.setAttribute(BEND, want.inset ? 'send inset' : 'send');
    else root.removeAttribute(BEND);
    if (!root.getAttribute('style')) root.removeAttribute('style');
  }

  const SPOTS = [[0.5, 0.5], [0.5, 0.2], [0.8, 0.5], [0.5, 0.8], [0.2, 0.5]];
  /** 发送键现在这个位置，中间和四边五个点里有几个真的点得到它。 */
  function reach(button) {
    const box = button.getBoundingClientRect();
    if (!box.width || !box.height) return 0;
    const mark = `${DOM_ATTR}-probe`; // 不能发的时候它本来就不接鼠标，查的这一下临时打开；查完就关，来不及画出来
    root.setAttribute(mark, '');
    over = null;
    try {
      return SPOTS.filter(([x, y]) => {
        const [px, py] = [box.left + box.width * x, box.top + box.height * y];
        if (px < 0 || py < 0 || px >= win.innerWidth || py >= win.innerHeight) return false;
        const hit = doc.elementFromPoint(px, py);
        // 我们自己的面板盖住它是说好的：点外面、按 Esc 就关，不为它挪来挪去。正在淡出的也算，不能只看开着哪个。
        const mine = button.contains(hit) || Boolean(hit?.closest?.(`[${DOM_ATTR}-panel]`));
        if (!mine) over = hit;
        return mine;
      }).length;
    } finally { root.removeAttribute(mark); }
  }

  /** 不能挪过去的原因：键不全在窗口和对话区里，会压住 Orca 的提示，或者对话太窄、让出一块就没地方打字了。没有就是 null。 */
  function misfit(button, { inset }) {
    const editor = find(root, 'editor');
    if (inset && editor && editor.clientWidth - inset < LEAST_WRITE) return '对话太窄，让出一块就没地方打字了';
    const box = button.getBoundingClientRect();
    const note = find(root, 'notices')?.getBoundingClientRect();
    if (note?.height && box.left < note.right && box.right > note.left && box.top < note.bottom && box.bottom > note.top) return '会压住 Orca 的提示';
    const pane = root.getBoundingClientRect();
    const whole = box.left >= Math.max(0, pane.left) && box.top >= Math.max(0, pane.top) && box.right <= Math.min(win.innerWidth, pane.right) && box.bottom <= Math.min(win.innerHeight, pane.bottom);
    return whole ? null : '那里出了窗口或对话区';
  }

  /** 该挪就挪，挪完查一遍。试和放回都在同一口气里，画面上看不到来回。 */
  function settleBend(button) {
    const want = [...bends.values()].at(-1) ?? null;
    if (!want) { writeBend(null); bent = null; return; }
    if (!button) return;
    writeBend(want);
    const wrong = bendNow ? misfit(button, want) : '找不到发送键原来的位置';
    const fit = !wrong;
    // 换皮肤拍旧样子的那几十毫秒，浏览器说不出点到谁，先只看出没出界，拍完会再查一遍。
    const there = !fit ? -1 : blind() ? SPOTS.length : reach(button);
    if (there === SPOTS.length) { bent = want; return; }
    const why = fit ? over : null;
    writeBend(null);
    bent = null;
    // 放回去也一样点不到，说明是整个窗口被对话框之类盖住了，不是挪坏的，那就别动它。
    if (fit && there >= reach(button)) { writeBend(want); bent = want; return; }
    const what = fit ? `挡在上面的是 ${why?.tagName.toLowerCase()} ${why?.getAttribute(DOM_ATTR) ?? why?.closest('[role]')?.getAttribute('role') ?? String(why?.className?.baseVal ?? why?.className ?? '').slice(0, 40)}` : wrong;
    if (blockers.has(what)) return;
    blockers.add(what);
    onTrouble(`发送键挪过去以后点不到，先放回原位，空出来再挪。${what}`);
  }

  const hiddenNames = () => [...new Set([...hidden.values()].flat())];

  function applyHidden() {
    const names = hiddenNames().sort().join(' ');
    const attr = `${DOM_ATTR}-hide`;
    if ((root.getAttribute(attr) ?? '') === names) return;
    if (names) root.setAttribute(attr, names);
    else root.removeAttribute(attr);
  }

  return Object.assign(chat, {
    scan,
    slot(name) {
      const box = boxes[name];
      const there = name === 'send' || name === 'tools' ? geometry[name] : ['under', 'pane'].includes(name) || geometry.frame;
      return box?.isConnected && there ? box : null;
    },
    /** 坐标从对话区左上角算起；wide 为真时从整个窗口的左上角算起，给垫在窗口底下的画用。 */
    geometry(wide = false) {
      if (!wide) return geometry;
      const { left, top } = geometry.at;
      const shift = (box) => box && { ...box, left: snap(box.left + left), top: snap(box.top + top) };
      return { ...geometry, pane: { width: win.innerWidth, height: win.innerHeight }, chat: { left, top, ...geometry.pane }, frame: shift(geometry.frame), tools: shift(geometry.tools), send: shift(geometry.send), home: shift(geometry.home) };
    },
    area: () => geometry.pane.width * geometry.pane.height,
    /** 挪着或想挪发送键时才有事做。 */
    recheck() { if (bends.size && chat.visible && root.isConnected) place(); },
    bend(owner, { x = 0, y = 0, inset = 0 } = {}) {
      if (![x, y, inset].every(Number.isFinite)) throw new Error('bend 的 x、y、inset 要是数字');
      const next = { x: snap(x), y: snap(y), inset: Math.max(0, Math.round(inset)) };
      if (!same(next, bends.get(owner))) { // 画法每动一下都可能叫一次，没变就不折腾
        bends.delete(owner); // 后说的算数
        bends.set(owner, next);
        setBend();
      }
      return () => { bends.delete(owner); setBend(); };
    },
    headroom(owner, height) {
      rooms.set(owner, Math.min(200, Math.max(0, Math.round(height) || 0)));
      setHeadroom();
      return () => { rooms.delete(owner); setHeadroom(); };
    },
    hide(owner, names) {
      const redo = () => { applyHidden(); soon(); }; // 藏了谁，工具栏的空位就变了
      hidden.set(owner, [...(hidden.get(owner) ?? []), ...names]);
      redo();
      return () => { hidden.delete(owner); redo(); };
    },
    stop() {
      hangUp();
      resize.disconnect();
      win.clearTimeout(doneTimer);
      win.clearTimeout(settleTimer);
      win.clearTimeout(labelTimer);
      label.disconnect();
      hidden.clear();
      rooms.clear();
      setHeadroom();
      bends.clear();
      writeBend(null);
      applyHidden();
      root.removeAttribute(`${DOM_ATTR}-chat`);
      front.remove();
      back.remove();
    },
  });
}

export function watchChats({ win, orca, blind, onScan, onPlaces, onChange, onMove, onState, onTrouble }) {
  const doc = win.document;
  const chats = new Map(); // root → chat
  const feeds = createFeeds({ win, orca });
  let timer = 0;
  let tail = 0;
  let last = 0;
  let stopped = false;

  const run = () => {
    timer = 0;
    if (stopped) return;
    last = win.performance.now();
    const roots = new Set(doc.querySelectorAll(ANCHORS.root.css));
    for (const [root, chat] of chats) {
      if (roots.has(root) && root.isConnected) continue;
      chat.stop();
      chats.delete(root);
    }
    for (const root of roots) {
      if (!chats.has(root)) chats.set(root, createChat({ win, feeds, root, blind, onChange, onMove, onState, onTrouble, soon }));
      chats.get(root).scan();
    }
    feeds.sweep();
    onScan();
    onPlaces([...chats.values()].filter((chat) => chat.visible));
    win.clearTimeout(tail);
    tail = win.setTimeout(() => chats.forEach((chat) => chat.recheck()), SETTLED_MS);
  };
  // 出字时页面变动很密，攒一攒再看，一秒最多八次；没有变动就完全不跑。
  const soon = () => {
    if (!timer && !stopped) timer = win.setTimeout(run, Math.max(0, last + SCAN_GAP_MS - win.performance.now()));
  };
  const ours = (node) => node.nodeType === 1 && node.closest(`[${DOM_ATTR}]`);
  const observer = new win.MutationObserver((records) => {
    if (records.some((record) => !ours(record.target))) soon();
  });

  return {
    start() {
      observer.observe(doc.body, {
        subtree: true, childList: true, attributes: true,
        attributeFilter: [ANCHORS.working.attr, 'data-native-chat-composer-scope', 'data-native-chat-critical-action', 'data-native-chat-context-usage', 'disabled', 'hidden', 'class'],
      });
      win.addEventListener('resize', soon);
      run();
    },
    all: () => [...chats.values()],
    look: soon,
    stop() {
      stopped = true;
      observer.disconnect();
      win.removeEventListener('resize', soon);
      win.clearTimeout(timer);
      win.clearTimeout(tail);
      for (const chat of chats.values()) chat.stop();
      chats.clear();
      feeds.stop();
    },
  };
}

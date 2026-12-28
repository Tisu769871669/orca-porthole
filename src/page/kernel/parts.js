// 部件的一生：挂载 → 更新 → 休眠 / 醒来 → 拆除。
//
// 一个部件分两半：
//   意思（src/parts/）  要哪些状态、算出要画什么、能做什么动作。只写一遍。
//   画法（皮肤的 draw/） 画成什么样、挂在哪。每套皮肤各写各的。
// 每次叫它们做事都包在 guard 里：谁报错就只撤掉这一个部件，记一条日志，别的照常。
import { DOM_ATTR, SCRIPT_SCHEME } from '../../identity.mjs';
import { same } from './store.js';

export const CHAT_SLOTS = ['backdrop', 'under', 'pane', 'frame', 'tools', 'send', 'above', 'below'];
export const WINDOW_SLOTS = ['window', 'overlay'];
export const CHAT_KEYS = ['chat', 'moment', 'input', 'context', 'speed', 'cache', 'options', 'link'];
export const WINDOW_KEYS = ['agents', 'quota', 'settings', 'saved', 'skins', 'sky', 'motion', 'language', 'window', 'panel', 'minute'];

// 这几样变得勤。窗口失焦但还看得见时（放在旁边那块屏幕上）攒着画，最多晚这么久，最后一次一定画上。
const QUIET = new Set(['speed', 'context', 'cache', 'window', 'minute']);
const LATE_MS = 2000;
const MAX_DPR = 2;

export function checkPart(def) {
  if (!def || typeof def !== 'object') return ['部件文件要 export default 一个对象'];
  const wrong = [];
  if (!/^[a-z][a-z0-9-]*$/.test(def.id ?? '')) wrong.push('id 要用小写字母、数字和连字符');
  if (!['chat', 'window'].includes(def.scope)) wrong.push("scope 只能是 'chat' 或 'window'");
  const keys = def.scope === 'window' ? WINDOW_KEYS : [...CHAT_KEYS, ...WINDOW_KEYS];
  for (const key of def.needs ?? []) if (!keys.includes(key)) wrong.push(`needs 里不认识 ${key}`);
  if (typeof def.view !== 'function') wrong.push('缺 view(state)');
  if (def.panel && !def.needs?.includes('panel')) wrong.push('面板的 needs 里要有 panel');
  if (def.fallback) wrong.push(...checkPainter(def.fallback, def.scope).map((text) => `fallback ${text}`));
  return wrong;
}

export function checkPainter(painter, scope) {
  if (!painter || typeof painter !== 'object') return ['画法文件要 export default 一个对象'];
  const slots = scope === 'window' ? WINDOW_SLOTS : CHAT_SLOTS;
  return [
    ...(slots.includes(painter.slot) ? [] : [`slot 只能是 ${slots.join('、')}`]),
    ...(typeof painter.mount === 'function' ? [] : ['缺 mount(ctx, view)']),
  ];
}

/** 装不下就先收起次要的：data-rank 大的先走，没写的永远留着，实在不够时由它自己缩。 */
export function fitRow(row) {
  const all = [...row.children];
  const ranked = all.filter((node) => Number(node.dataset.rank) > 0).sort((a, b) => b.dataset.rank - a.dataset.rank);
  for (const node of ranked) node.hidden = false;
  // 靠右排的时候多出来的在左边，scrollWidth 量不到，所以看每个东西真正到了哪；有字被压成省略号也算装不下。
  const fits = () => {
    const { left, right } = row.getBoundingClientRect();
    return all.every((node) => {
      if (node.hidden) return true;
      const box = node.getBoundingClientRect();
      return box.left >= left - 0.5 && box.right <= right + 0.5 && node.scrollWidth <= node.clientWidth + 1;
    });
  };
  for (const node of ranked) {
    if (fits()) return;
    node.hidden = true;
  }
}

export function createParts({ win, scheduler, windowStore, baseSheet, adapter, language, changeSetting, refreshQuota, tokens, report, panels }) {
  const entries = new Map(); // id → { def, failed, broken: Map<皮肤版本, 原因>, instances: Map<placeKey, instance> }
  let places = [];           // [{ key, scope, store, slot(name) → 元素或 null, chat, geometry() }]
  let skin = null;           // { id, build, draws: Map<部件 id, 画法>, assets }，没有皮肤就是 null
  let active = true;
  let focused = true;
  let visible = true;
  let lateTimer = 0;
  let queued = false;

  // ── 该用谁来画 ──────────────────────────────────────────

  function painterFor(entry) {
    const settings = windowStore.get('settings');
    if (!active || !settings || entry.failed) return null;
    const { def } = entry;
    // 总开关关了、皮肤挂不上：只留下标明 always 的（设置入口），用它自带的朴素画法。
    if (!settings.enabled || !skin) return def.always ? def.fallback ?? null : null;
    if (def.when && guard(entry, null, 'when', () => Boolean(def.when(settings))) !== true) return null;
    const own = entry.broken.has(skin.build) ? null : skin.draws.get(def.id);
    return own ?? def.fallback ?? null;
  }

  // ── 出错 ────────────────────────────────────────────────

  function fail(entry, instance, step, error) {
    if (entry.failed) return;
    // 画法坏了只怪这套皮肤，换一套还能用；意思坏了，或自带的画法也坏了，这个部件就整个撤掉。
    const blameSkin = instance && instance.painter !== entry.def.fallback && instance.skin;
    if (blameSkin) {
      if (entry.broken.has(blameSkin.build)) return;
      entry.broken.set(blameSkin.build, `${step}：${error?.message ?? error}`);
    } else entry.failed = `${step}：${error?.message ?? error}`;
    report({ type: 'part-failed', part: entry.def.id, skin: blameSkin ? blameSkin.id : null, step, error: String(error?.stack ?? error).slice(0, 600) });
    for (const item of [...entry.instances.values()]) unmount(item);
    reconcileSoon();
  }

  function guard(entry, instance, step, fn) {
    try { return fn(); } catch (error) { fail(entry, instance, step, error); return undefined; }
  }

  /** 位置，按它挂在哪来算坐标。 */
  const whereOf = (instance) => instance.place.geometry(instance.painter.slot);

  // ── 状态 → 要画什么 ─────────────────────────────────────

  const stateOf = (place) => (place.store ? { ...windowStore.all(), ...place.store.all() } : windowStore.all());
  const t = (zh, en) => (language() === 'zh' ? zh : en);

  function look(instance) {
    const { def } = instance.entry;
    const state = stateOf(instance.place);
    if (def.panel) {
      const open = state.panel === def.id;
      if (open && !instance.opened) instance.mine = { ...def.start }; // 每次打开都从头来
      instance.opened = open; // 关着也要记，下面那行会提前走
      // 关着的面板不重算，留着关上那一刻的内容，画法好慢慢收起来。入口（always）除外，它关着也看得见。
      if (!open && instance.next && !def.always) return { ...instance.next, open: false };
    }
    return guard(instance.entry, null, 'view', () => def.view(state, { t, mine: instance.mine, now: Date.now() }));
  }

  /** 要画的东西真变了，才去要一帧。 */
  function refresh(instance) {
    instance.stale = false;
    const next = look(instance);
    if (!instance.alive || same(next, instance.next)) return;
    instance.next = next;
    scheduler.request(instance, () => {
      const before = instance.view;
      instance.view = instance.next;
      call(instance, 'update', instance.view, before);
    });
  }

  const call = (instance, name, ...args) => guard(instance.entry, instance, name, () => instance.hooks[name]?.(...args));

  // ── 挂载和拆除 ──────────────────────────────────────────

  function mount(entry, place, box, painter) {
    const doc = win.document;
    const host = doc.createElement('div');
    host.setAttribute(DOM_ATTR, entry.def.id);
    host.style.cssText = 'position:absolute;inset:0;pointer-events:none;';
    const root = host.attachShadow({ mode: 'open' });
    const own = new win.CSSStyleSheet();
    root.adoptedStyleSheets = [baseSheet, own];
    const instance = {
      entry, place, host, box, painter, skin, mine: { ...entry.def.start }, cleanups: new Set(), hooks: {},
      alive: true, asleep: false, stale: false, opened: false, view: undefined, next: undefined, deeds: {}, off: new win.AbortController(), root,
    };
    if (entry.def.panel) host.setAttribute(`${DOM_ATTR}-panel`, ''); // 开着、正在收起，都认得出是我们自己的面板
    entry.instances.set(place.key, instance);
    instance.view = instance.next = look(instance);
    if (!instance.alive) return;
    guard(entry, instance, 'css', () => own.replaceSync(painter.css ?? ''));
    if (!instance.alive) return;
    box.append(host); // 先接到页面上，画法在 mount 里就量得到大小
    // 点我们的东西不抢焦点，正在打的字、选中的一段都还在；要打字的框除外。
    host.addEventListener('mousedown', (event) => { if (!event.composedPath()[0].matches?.('input, textarea')) event.preventDefault(); }, { signal: instance.off.signal });
    instance.hooks = guard(entry, instance, 'mount', () => painter.mount(makeContext(instance, root), instance.view)) ?? {};
    if (!instance.alive) return;
    call(instance, 'update', instance.view, undefined);
    if (instance.alive && !awakeFor(instance)) sleep(instance, true);
  }

  function unmount(instance) {
    if (!instance.alive) return;
    instance.alive = false;
    instance.entry.instances.delete(instance.place.key);
    scheduler.drop(instance);
    // 画法自己的收尾也可能出错；不管怎样，下面的清理一定要做完。
    try { instance.hooks.unmount?.(); } catch (error) { fail(instance.entry, instance, 'unmount', error); }
    instance.off.abort();
    for (const clean of [...instance.cleanups].reverse()) try { clean(); } catch {}
    instance.cleanups.clear();
    instance.host.remove();
  }

  const awakeFor = (instance) => focused && windowStore.get('motion') !== 'still' && instance.place.visible !== false;

  function sleep(instance, value) {
    if (instance.asleep === value) return;
    instance.asleep = value;
    call(instance, 'sleep', value);
  }

  function makeContext(instance, root) {
    const { entry, place } = instance;
    const wrap = (step, fn) => (...args) => (instance.alive ? guard(entry, instance, step, () => fn(...args)) : undefined);
    const cleanup = (fn) => {
      const once = () => { if (instance.cleanups.delete(once)) fn(); };
      instance.cleanups.add(once);
      return once;
    };
    const el = (spec, props = {}, ...children) => {
      const [tag, ...classes] = spec.split('.');
      const node = win.document.createElement(tag || 'div');
      if (classes.length) node.className = classes.join(' ');
      for (const [name, value] of Object.entries(props)) {
        if (name === 'text') node.textContent = value;
        else if (value !== null && value !== undefined && value !== false) node.setAttribute(name, value === true ? '' : value);
      }
      node.append(...children.flat().filter((child) => child !== null && child !== undefined && child !== false));
      return node;
    };
    const asset = (name) => {
      const item = instance.skin?.assets.get(name);
      if (!item) throw new Error(`这套皮肤的 assets/ 里没有 ${name}`);
      return item;
    };
    // 动作属于“意思”那一半，画法只管点了哪个。
    const keep = (patch) => { if (!instance.alive) return; instance.mine = { ...instance.mine, ...patch }; refresh(instance); };
    // 只关自己：等 Orca 回话的工夫，可能已经换开了别的面板。
    const close = () => { const { open } = panels(); if (open?.name === entry.def.id && open.chat === place.chat) panels().close(); };
    const deeds = guard(entry, null, 'actions', () => entry.def.actions?.({
      get state() { return stateOf(place); },
      get mine() { return instance.mine; },
      keep, t, refreshQuota,
      act: adapter.actions(place.chat),
      set: changeSetting,
      panel: { toggle: (name) => panels().toggle(name, place.chat), close },
    })) ?? {};
    // 面板都有这两样：键盘移到哪个、关掉。
    if (entry.def.panel) { deeds.aim ??= (id) => keep({ aim: id }); deeds.close ??= close; }
    instance.deeds = Object.freeze(Object.fromEntries(Object.entries(deeds).map(([name, fn]) => [name, (...args) => (instance.alive ? guard(entry, null, name, () => fn(...args)) : undefined)])));
    return Object.freeze({
      root, el, t,
      get place() { return whereOf(instance); },
      get sky() { return windowStore.get('sky'); },
      get motion() { return windowStore.get('motion'); },
      /** 现在这套颜色的实际数值，给画布用；样式里直接写 var(--ink)。 */
      get tokens() { return tokens(); },
      do: instance.deeds,
      fit: fitRow,
      on(target, type, fn, options = {}) {
        target.addEventListener(type, wrap(`on ${type}`, fn), { ...options, signal: instance.off.signal });
      },
      after(ms, fn) {
        const stop = cleanup(() => win.clearTimeout(timer));
        const run = wrap('after', fn);
        const timer = win.setTimeout(() => { stop(); run(); }, ms);
        return stop;
      },
      animate: (fn, options) => scheduler.animate(instance, fn, options),
      /** 铺满挂载位的画布，清晰度、大小变化和收尾都管好。大小变了会叫 place()，在那里重画。 */
      canvas(type = '2d', options) {
        const node = el('canvas');
        node.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;';
        root.append(node);
        const board = { node, g: node.getContext(type, options), width: 0, height: 0, scale: 1 };
        const fit = () => {
          const { clientWidth, clientHeight } = instance.host;
          const scale = Math.min(win.devicePixelRatio || 1, MAX_DPR);
          if (clientWidth === board.width && clientHeight === board.height && scale === board.scale) return false;
          Object.assign(board, { width: clientWidth, height: clientHeight, scale });
          node.width = Math.max(1, Math.round(clientWidth * scale));
          node.height = Math.max(1, Math.round(clientHeight * scale));
          if (type === '2d') board.g?.setTransform(scale, 0, 0, scale, 0, 0);
          return true;
        };
        fit();
        const watch = new win.ResizeObserver(() => { if (instance.alive && fit()) call(instance, 'place', whereOf(instance)); });
        watch.observe(instance.host);
        cleanup(() => {
          watch.disconnect();
          if (type !== '2d') board.g?.getExtension('WEBGL_lose_context')?.loseContext();
          node.width = node.height = 0; // 马上还掉显存，不等垃圾回收
          node.remove();
        });
        return board;
      },
      image: (name) => asset(name).bitmap ?? (() => { throw new Error(`${name} 不是图片`); })(),
      url: (name) => asset(name).url,
      text: (name) => asset(name).text,
      /** 名字里带 .more. 的素材换好以后才送到：到了（或已经到了）就叫一次 fn，给的是原始字节。 */
      later(name, fn) { const run = wrap('later', fn); if (instance.skin?.assets.has(name)) run(asset(name).bytes); else (instance.late ??= new Map()).set(name, run); },
      /** .bin 素材的原始字节，几个部件拿到的是同一份，别改它。 */
      bytes: (name) => asset(name).bytes ?? (() => { throw new Error(`${name} 不是 .bin`); })(),
      /** 请正文区从输入框往上让出这么高。再叫一次就换成新的高度，拆掉时自动还回去。 */
      headroom(height) { instance.yield?.(); instance.yield = cleanup(adapter.headroom(place.chat, instance, height)); },
      /** 把发送键从原位平移 x、y，输入的字右边让出 inset。再叫一次就换，拆掉时自动还原。点不到时会自己放回原位，看 ctx.place.bent。 */
      bend(how) { const undo = adapter.bend(place.chat, instance, how); instance.unbend ??= cleanup(undo); },
      hide(...names) { return cleanup(adapter.hide(place.chat, instance, names)); },
      log: (message) => report({ type: 'part-log', part: entry.def.id, message: String(message).slice(0, 300) }),
    });
  }

  // ── 对账：该有的挂上，不该有的撤掉 ───────────────────────

  function reconcile() {
    for (const entry of entries.values()) {
      const painter = painterFor(entry);
      for (const instance of [...entry.instances.values()]) {
        const place = places.find((item) => item.key === instance.place.key);
        const right = painter && place && instance.painter === painter && instance.skin === skin
          // Orca 重画时可能把我们挂的盒子整个换掉，换了就跟着重挂。
          && place.slot(painter.slot) === instance.box && instance.host.isConnected;
        if (right) instance.place = place;
        else unmount(instance);
      }
      if (!painter || entry.failed) continue;
      for (const place of places) {
        if (place.scope !== entry.def.scope || entry.instances.has(place.key)) continue;
        const box = place.slot(painter.slot);
        if (box) mount(entry, place, box, painter);
        if (painterFor(entry) !== painter) break; // 刚才挂坏了，稍后重新对账
      }
    }
    refreshAwake();
  }

  function reconcileSoon() {
    if (queued) return;
    queued = true;
    win.queueMicrotask(() => { queued = false; reconcile(); });
  }

  function everyInstance(fn) {
    for (const entry of entries.values()) for (const instance of [...entry.instances.values()]) fn(instance);
  }

  const dropLate = () => { win.clearTimeout(lateTimer); lateTimer = 0; };
  /** 攒着的一次画上。 */
  function catchUp() {
    dropLate();
    everyInstance((instance) => { if (instance.stale) refresh(instance); });
  }

  function refreshAwake() {
    let any = false;
    everyInstance((instance) => {
      const awake = awakeFor(instance);
      any ||= awake;
      sleep(instance, !awake);
    });
    scheduler.setAwake(any);
  }

  // 没包住的报错（比如画法自己加的监听、没接的 Promise），按脚本网址认主：
  //   方案://parts/<部件>.js 是意思那一半，方案://draw/<皮肤版本>/<部件>.js 是画法那一半。
  const owner = new RegExp(`${SCRIPT_SCHEME}://(?:parts|draw/([0-9a-f]+))/([a-z0-9-]+)\\.js`);
  const onError = (event) => {
    const reason = event.error ?? event.reason;
    const [, build, id] = owner.exec(`${event.filename ?? ''}\n${reason?.stack ?? ''}`) ?? [];
    const entry = entries.get(id);
    if (!entry) return;
    const drawn = build ? [...entry.instances.values()].find((item) => item.skin?.build === build && item.painter !== entry.def.fallback) : null;
    if (build && !drawn) return; // 已经拆掉的画法留下的余音，不算数
    fail(entry, drawn, '运行', reason ?? event.message);
  };
  win.addEventListener('error', onError);
  win.addEventListener('unhandledrejection', onError);

  return {
    register(def) {
      const wrong = checkPart(def);
      if (wrong.length) {
        report({ type: 'part-rejected', part: String(def?.id ?? '?').slice(0, 60), error: wrong.join('；') });
        return false;
      }
      if (entries.has(def.id)) return false;
      entries.set(def.id, { def, failed: null, broken: new Map(), instances: new Map() });
      reconcile();
      return true;
    },
    /**
     * 换皮肤：旧的全部拆掉、新的全部挂上，一口气做完，中间不会漏出一帧空白。
     * @returns 这套皮肤一个部件都画不出来时说原因，否则 null
     */
    useSkin(next) {
      skin = next;
      const wanted = next ? next.draws.size : 0;
      if (next) {
        for (const [id, painter] of [...next.draws]) {
          const wrong = entries.has(id) ? checkPainter(painter, entries.get(id).def.scope) : ['没有这个部件'];
          if (!wrong.length) continue;
          next.draws.delete(id);
          report({ type: 'part-rejected', part: id, skin: next.id, error: wrong.join('；') });
        }
      }
      reconcile();
      if (!wanted) return null;
      const reasons = [...next.draws.keys()].map((id) => entries.get(id).broken.get(next.build) ?? null);
      return reasons.every(Boolean) ? `部件一个都画不出来（${reasons[0] ?? '画法全都不合规'}）` : null;
    },
    /** 不急的素材到了，告诉等着它的。 */
    arrived(name) { everyInstance((instance) => { const run = instance.skin === skin && instance.late?.get(name); if (run) { instance.late.delete(name); run(skin.assets.get(name).bytes); } }); },
    setPlaces(next) {
      places = next;
      reconcile();
    },
    /** 某个对话（chat 有值）或整个窗口的状态变了。 */
    changed(keys, chat = null) {
      if (!chat && keys.includes('settings')) reconcile();
      if (!chat && keys.includes('motion')) refreshAwake();
      everyInstance((instance) => {
        if (chat && instance.place.chat !== chat) return;
        const mine = keys.filter((key) => instance.entry.def.needs?.includes(key));
        if (!mine.length) return;
        // 藏起来时发送键也不急，回来再画
        if (focused || !mine.every((key) => QUIET.has(key) || (!visible && key === 'input'))) return refresh(instance);
        instance.stale = true;
        if (visible) lateTimer ||= win.setTimeout(catchUp, LATE_MS);
      });
    },
    /** 开着的面板，给键盘用。 */
    panel(name, chat) {
      const entry = entries.get(name);
      const instance = entry && [...entry.instances.values()].find((item) => item.place.chat === chat);
      return instance ? { host: instance.host, root: instance.root, view: instance.next, do: instance.deeds, up: entry.def.panel?.up } : null;
    },
    /** 位置或大小变了，马上跟上，不等下一帧。 */
    moved(chat) {
      everyInstance((instance) => { if (instance.place.chat === chat) call(instance, 'place', whereOf(instance)); });
    },
    recolor() {
      everyInstance((instance) => { if (instance.hooks.recolor) scheduler.request(instance.hooks, () => { if (instance.alive) call(instance, 'recolor', tokens()); }); });
    },
    /** @param shown 窗口看得见没有。藏起来、最小化时攒着的都等回来再画 */
    setFocused(value, shown = true) {
      const back = (value && !focused) || (shown && !visible);
      focused = value;
      visible = shown;
      refreshAwake();
      if (back) catchUp();
      else if (!shown) dropLate();
    },
    setActive(value) {
      if (active === value) return;
      active = value;
      reconcile();
    },
    failed(instance, step, error) {
      if (instance?.entry) fail(instance.entry, instance, step, error);
    },
    list: () => [...entries.values()].map(({ def, failed, broken, instances }) => ({
      id: def.id, scope: def.scope, mounted: instances.size, failed,
      brokenHere: Boolean(skin && broken.has(skin.build)),
      plain: [...instances.values()].some((item) => item.painter === def.fallback),
    })),
    destroy() {
      dropLate();
      active = false;
      reconcile();
      entries.clear();
      win.removeEventListener('error', onError);
      win.removeEventListener('unhandledrejection', onError);
    },
  };
}

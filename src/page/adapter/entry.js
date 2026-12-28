// 设置入口放哪。只算出位置，不往 Orca 的顶栏里塞东西。
//
// 只认两处：标签右边那一段，和最下面的状态栏。都放不下，才在整条顶栏里随便找一处，总得有个入口。
// 顶栏上的按钮、标签都算占着的，窗口自己的三个按钮在哪由系统告诉（windowControlsOverlay）。
//
// 让位马上让：盯着这几条栏，Orca 一动就量，赶在这一帧画出来之前挪开。
// 变宽、搬回来要慢：空出来的比要用的多一点，还一直空着几秒，才动。不然标题长短一变，入口就来回跳。
import { ANCHORS } from './anchors.js';

const TAKEN = 'button, input, a[href], img, [data-tab-id], [role=tab]';
// 弹出来的菜单、对话框，拖标签时跟着鼠标的影子，都盖在最上面，一会儿就走，不算占着。“+”的菜单滑出来时会往上探进顶栏几个像素。
const FLOATING = '[data-radix-popper-content-wrapper], [role=menu], [role=dialog], [role=alertdialog], [data-testid=tab-drag-preview]';
const WIDE = 96;  // 图标加两个字
const LEAST = 30; // 只放图标
const GAP = 6;    // 两边各离 Orca 的东西这么远
// 变好之前要多空出来的。只放图标时只多要 3：标签开满后，Orca 在“+”和“⋯”中间总留着 46 像素，要多了就再也回不来。
const SPARE = { [WIDE]: 24, [LEAST]: 3 };
const STEADY_MS = 3000;

// 从好到差排好的几种放法。
const CHOICES = [['right', WIDE], ['right', LEAST], ['status', WIDE], ['status', LEAST], ['any', WIDE], ['any', LEAST]];
const PROPER = 4; // 前四种是说好的两处，后面是没办法时用的

/** 一条横带里空着的几段，从右往左。boxes 是占着的 [左, 右]。 */
export function gapsIn(boxes, from, to) {
  const gaps = [];
  let right = to;
  for (const [left, end] of [...boxes].sort((a, b) => b[1] - a[1])) {
    if (right > Math.max(end, from)) gaps.push([Math.max(end, from), right]);
    right = Math.min(right, left);
    if (right <= from) return gaps;
  }
  if (right > from) gaps.push([from, right]);
  return gaps;
}

/**
 * 它真正露出来的那一块：往上找会裁东西的祖先，挨个裁一下，裁没了返回 null。
 * 对话、文件列表、改动对比滚起来，里面的按钮、链接、图片看不见了，坐标却还落在顶栏或状态栏这一条里。
 * @param rules 这一次量里问过的祖先，一条栏里的东西祖先大多一样，不重复问
 */
function shownPart(win, node, box, rules) {
  const ask = (one) => {
    if (!rules.has(one)) {
      const { position, overflowX, overflowY } = win.getComputedStyle(one);
      rules.set(one, { position, cut: overflowX !== 'visible' || overflowY !== 'visible' ? one.getBoundingClientRect() : null });
    }
    return rules.get(one);
  };
  let { left, right, top, bottom } = box;
  let { position } = ask(node);
  for (let up = node.parentElement; up && position !== 'fixed'; up = up.parentElement) {
    const rule = ask(up);
    if (position === 'absolute' && rule.position === 'static') continue; // 绝对定位的不归没定位的祖先管，它裁不到
    position = rule.position;
    if (!rule.cut) continue;
    [left, right] = [Math.max(left, rule.cut.left), Math.min(right, rule.cut.right)];
    [top, bottom] = [Math.max(top, rule.cut.top), Math.min(bottom, rule.cut.bottom)];
    if (right - left <= 1 || bottom - top <= 1) return null;
  }
  return { left, right, top, bottom };
}

/**
 * @param pinned 设置面板开着没有：开着时只让位，不变宽、不搬回来
 * @param onMove 位置变了
 */
export function createEntrySpot({ win, pinned = () => false, onMove = () => {} }) {
  const doc = win.document;
  let spot = null;
  let at = -1;        // 现在用的是 CHOICES 里第几种，-1 是没有入口
  let size = '';
  let since = [];     // 第几种放法是从什么时候起一直空着的
  let timer = 0;
  let watched = [];
  let stopped = false;

  /** 量一遍：两条栏各空着哪几段，顺便记下以后要盯着谁。 */
  function measure() {
    const controls = win.navigator.windowControlsOverlay;
    const area = controls?.visible ? controls.getTitlebarAreaRect() : null;
    const height = Math.round(area?.height || 36);
    const right = Math.min(area?.right ?? Infinity, win.innerWidth);
    const onTop = (box) => box.top < height && box.bottom > 0;

    const strips = new Map();
    for (const node of doc.querySelectorAll(ANCHORS.tabs.css)) {
      const box = node.getBoundingClientRect();
      if (box.width && onTop(box)) strips.set(node, box);
    }
    const status = doc.querySelector(ANCHORS.status.css);
    const low = status?.getBoundingClientRect();

    // 标签右边从哪算起：左右分屏时有两条标签栏，看最靠右的；一个标签都没有时，从左边栏右边算起。
    let from = Math.max(0, doc.querySelector(ANCHORS.sidebar.css)?.getBoundingClientRect().right ?? 0, ...[...strips.values()].map((box) => box.right));
    const [top, bottom, nodes] = [[], [], []];
    const rules = new Map();
    const inLow = (box) => low?.height && box.top < low.bottom && box.bottom > low.top;
    for (const node of doc.querySelectorAll(TAKEN)) {
      const whole = node.getBoundingClientRect();
      if (whole.width <= 1 || whole.height <= 1 || !(onTop(whole) || inLow(whole))) continue;
      const box = shownPart(win, node, whole, rules);
      if (!box) continue;
      if (onTop(box)) {
        if (node.closest(FLOATING)) continue;
        nodes.push(node);
        // 标签多得要滚时，滚出去的看不见，不占地方。
        const strip = strips.get(node.closest(ANCHORS.tabs.css));
        const taken = strip ? [Math.max(box.left, strip.left), Math.min(box.right, strip.right)] : [box.left, box.right];
        if (taken[1] <= taken[0]) continue;
        top.push(taken);
        if (node.matches(ANCHORS.tab.css)) from = Math.max(from, taken[1]);
      } else if (inLow(box) && !node.closest(FLOATING)) bottom.push([box.left, box.right]);
    }

    const bar = { top: 0, height, edge: 'top' };
    return {
      right: top.length ? { ...bar, gaps: gapsIn(top, from, right) } : null,
      any: top.length ? { ...bar, gaps: gapsIn(top, area?.left ?? 0, right) } : null,
      status: low?.height ? { top: low.top, height: low.height, edge: 'bottom', gaps: gapsIn(bottom, low.left, low.right - 8) } : null,
      watch: () => ({ strips: [...strips.keys()], nodes, status, height }),
    };
  }

  /** @returns 变了没有 */
  function update({ rewatch = true } = {}) {
    if (stopped) return false;
    const bars = measure();
    if (rewatch) watch(bars.watch());
    const now = win.performance.now();
    const still = pinned();
    const before = size;
    size = `${win.innerWidth}×${win.innerHeight}`;

    /** 第 i 种放法用得上的那一段空，没有就是 undefined。near 是现在的位置，只要挨着它的那段。 */
    const fit = (i, spare = 0, near = null) => bars[CHOICES[i][0]]?.gaps
      .find(([a, b]) => b - a >= CHOICES[i][1] + GAP * 2 + spare && (!near || (a < near.left + near.width && b > near.left)));
    const first = (from, to) => { for (let i = from; i < to; i += 1) if (fit(i)) return i; return -1; };
    /** 不得不挪时去哪：先是一样的或差一点的，免得一挪就变宽。 */
    const best = (from) => [first(from, PROPER), first(0, PROPER), first(PROPER, CHOICES.length)].find((i) => i >= 0) ?? -1;

    let next = at;
    let gap = null;
    if (at < 0 || (size !== before && !still)) next = best(0); // 刚打开，或者窗口大小变了
    else {
      gap = fit(at, 0, spot); // 原地还放得下，就跟着右边的邻居走
      if (!gap) next = best(at);
    }

    win.clearTimeout(timer);
    timer = 0;
    since.length = Math.min(Math.max(next, 0), PROPER); // 只记比现在好的
    for (let i = 0; i < since.length; i += 1) since[i] = !still && fit(i, SPARE[CHOICES[i][1]]) ? since[i] ?? now : undefined;
    const better = since.findIndex((when) => when !== undefined);
    if (better >= 0) {
      const wait = since[better] + STEADY_MS - now;
      if (wait > 0) timer = win.setTimeout(notice, wait);
      else {
        next = better;
        gap = fit(better, SPARE[CHOICES[better][1]]);
        since.length = better;
      }
    }

    at = next;
    let place = null;
    if (at >= 0) {
      const [name, width] = CHOICES[at];
      const { top, height, edge } = bars[name];
      place = { left: Math.round((gap ?? fit(at))[1] - GAP - width), top, width, height, edge };
    }
    if (JSON.stringify(place) === JSON.stringify(spot)) return false;
    spot = place;
    return true;
  }

  const notice = (options) => { if (update(options)) onMove(); };

  // 改标题、开关标签、多出按钮，这几条栏里都有动静；拖宽侧栏这类只变大小的，靠量大小发现。两样都赶在画出来之前。
  const changes = new win.MutationObserver(() => notice());
  const sizes = new win.ResizeObserver(() => notice({ rewatch: false })); // 量大小的回话里不能再改登记，会惹浏览器报警
  function watch({ strips, nodes, status, height }) {
    const flat = (node) => node.getBoundingClientRect().height < height * 1.5;
    const seen = new Set(status ? [status] : []);
    const roots = new Set(seen);
    // 顶栏是几块拼起来的，从每样东西往上找，到还是一条横的为止，就是它那一块。
    for (const node of [...strips, ...nodes]) {
      let root = node;
      while (root.parentElement && !seen.has(root) && flat(root.parentElement)) { seen.add(root); root = root.parentElement; }
      if (!seen.has(root)) { seen.add(root); roots.add(root); }
    }
    // 标签一变长，从标签栏到最外面这几层里总有一层跟着变宽。
    const chain = strips.flatMap((node) => { const all = []; for (let up = node; up && !roots.has(up); up = up.parentElement) all.push(up); return all; });
    const next = [...roots, ...chain];
    if (next.length === watched.length && next.every((node, i) => node === watched[i])) return;
    watched = next;
    changes.disconnect();
    sizes.disconnect();
    for (const root of roots) changes.observe(root, { subtree: true, childList: true, characterData: true });
    for (const node of next) sizes.observe(node);
  }

  const onSize = () => notice();
  return {
    get: () => spot,
    update,
    notice,
    start: () => win.addEventListener('resize', onSize),
    stop() {
      stopped = true;
      changes.disconnect();
      sizes.disconnect();
      win.removeEventListener('resize', onSize);
      win.clearTimeout(timer);
    },
  };
}

// 面板：整个窗口同一时间只开一个。点外面、按 Esc 都能关，关掉后焦点回到输入框；上下左右选，回车定。
//
// 键盘照着画面走：画法给每个能选的东西写上 data-pick="编号"，这里按它们在屏幕上的位置找
// “往右那一个”是谁，所以星图、一排档位、一列开关都用同一套，画法不用自己管键盘。
import { DOM_ATTR } from '../../identity.mjs';

const ARROWS = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] };
const TYPING = 'input, textarea';
const BUSY = 'input, textarea, select, button, a[href], [contenteditable=true], [role=menu], [role=dialog]'; // 焦点在这些上面，说明人正要用它

/** 从 from 往某个方向走，最顺的是谁。这个方向上没有就返回 null。 */
export function nearest(from, others, [dx, dy]) {
  const middle = (box) => [box.left + box.width / 2, box.top + box.height / 2];
  const [x, y] = middle(from);
  let best = null;
  let least = Infinity;
  for (const item of others) {
    const [ox, oy] = middle(item.box);
    const along = (ox - x) * dx + (oy - y) * dy;
    const across = Math.abs((ox - x) * dy) + Math.abs((oy - y) * dx);
    if (along <= 1 || along * 4 < across) continue; // 差不多在旁边的不算“往这边”
    const cost = along + across * 2;
    if (cost < least) { least = cost; best = item; }
  }
  return best;
}

export function createPanels({ win, scheduler, partOf, onChange, focusInput }) {
  const doc = win.document;
  const off = new win.AbortController();
  let open = null;    // { name, chat }，chat 为 null 是整个窗口的
  let press = 0;      // 第几次按下鼠标
  let closedBy = null; // 被哪一次按下关掉的，免得同一下又把它点开

  const part = () => (open ? partOf(open.name, open.chat) : null);
  const inOurs = (node) => Boolean(node?.closest?.(`[${DOM_ATTR}]`));

  function change(next) {
    const before = open;
    open = next;
    onChange(before, next);
    if (next) part()?.do.opened?.(); // 部件想在每次打开时做点事，就写一个叫 opened 的动作
    // 排在这一帧所有重画之后：画法先把面板摆出来，焦点才放得进去。
    if (next) scheduler.request(panels, () => { if (open === next) focus(); });
  }

  function focus() {
    const now = part();
    if (!now) return;
    now.host.tabIndex = -1;
    now.host.style.outline = 'none';
    (now.root.querySelector('[data-focus]') ?? now.host).focus({ preventScroll: true });
  }

  function close({ refocus = true } = {}) {
    if (!open) return;
    const { chat } = open;
    change(null);
    if (refocus) focusInput(chat);
  }

  const panels = {
    get open() { return open; },
    toggle(name, chat = null) {
      if (open?.name === name && open.chat === chat) return close();
      // 点的正是开着它的那个按钮：按下时已经关了，抬起来别又打开。
      if (closedBy?.name === name && closedBy.chat === chat && closedBy.press === press) return undefined;
      if (partOf(name, chat)) change({ name, chat }); // 没有画法的打不开
      return undefined;
    },
    close,
    /** 对话切走、部件撤掉时，开着的也跟着关，不动焦点。 */
    check(chats) {
      if (open && ((open.chat && !chats.includes(open.chat)) || !part())) change(null);
    },
    destroy() {
      off.abort();
      scheduler.drop(panels);
      scheduler.drop(step);
      open = null;
    },
  };

  function options(now) {
    return [...now.root.querySelectorAll('[data-pick]')]
      .filter((node) => !node.disabled && node.getAttribute('aria-disabled') !== 'true')
      .map((node) => ({ id: node.dataset.pick, box: node.getBoundingClientRect() }))
      .filter(({ box }) => box.width && box.height);
  }

  function step(now, key) {
    const all = options(now);
    if (!all.length) return;
    const at = all.find((item) => item.id === now.view.aim);
    const go = (id) => {
      now.do.aim(id);
      // 面板比窗口高时能滚，停到哪就把哪露出来。
      scheduler.request(step, () => [...now.root.querySelectorAll('[data-pick]')].find((node) => node.dataset.pick === id)?.scrollIntoView({ block: 'nearest' }));
    };
    if (!at) return go(all[0].id);
    const others = all.filter((item) => item !== at);
    const way = ARROWS[key];
    let next = nearest(at.box, others, way);
    // 排成一行时上下也能用，反过来也一样：按先后走。向上是前一个，部件说了 up: 'next' 的反过来。
    if (!next && !nearest(at.box, others, [-way[0], -way[1]])) {
      const forward = key === 'ArrowRight' || key === (now.up === 'next' ? 'ArrowUp' : 'ArrowDown');
      next = all[all.indexOf(at) + (forward ? 1 : -1)] ?? null;
    }
    if (next) go(next.id);
    return undefined;
  }

  function onKey(event) {
    const now = part();
    if (!now) return;
    const active = doc.activeElement;
    const inside = !active || active === doc.body || active === now.host;
    // Orca 自己的菜单、对话框开着时，按键是给它的。
    if (!inside && active.closest('[role=dialog], [role=menu], [role=listbox]')) return;
    const composing = event.isComposing || event.keyCode === 229; // 输入法正在选字，回车和方向键都归它
    if (event.key === 'Escape' && !composing) {
      event.preventDefault();
      event.stopImmediatePropagation(); // Orca 的 Esc 是停止生成，不能漏过去
      close();
      return;
    }
    if (!inside || event.ctrlKey || event.metaKey || event.altKey) return;
    event.stopImmediatePropagation(); // Orca 见到有人打字会把光标抢回输入框
    if (composing) return;
    const field = now.root.activeElement?.matches(TYPING) ? now.root.activeElement : null;
    const sideways = event.key === 'ArrowLeft' || event.key === 'ArrowRight';
    if (ARROWS[event.key] && !(field?.value && sideways)) {
      event.preventDefault();
      step(now, event.key);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      if (now.view.aim !== null && now.view.aim !== undefined) now.do.pick(now.view.aim);
    } else if (event.key.length === 1 && !field) now.root.querySelector(TYPING)?.focus({ preventScroll: true }); // 直接打字就能搜
  }

  function onPress(event) {
    press += 1;
    const now = part();
    if (!now || event.composedPath().includes(now.host)) return;
    closedBy = { ...open, press };
    const { chat } = open;
    close({ refocus: false });
    // 等这一下点完再说：点的是别的能打字的地方就随它，正在划选文字也不打扰。
    win.addEventListener('pointerup', () => win.setTimeout(() => {
      const active = doc.activeElement;
      if (!off.signal.aborted && !open && (inOurs(active) || !active?.closest(BUSY)) && doc.getSelection()?.isCollapsed !== false) focusInput(chat);
    }), { once: true, capture: true, signal: off.signal });
  }

  win.addEventListener('keydown', onKey, { capture: true, signal: off.signal });
  win.addEventListener('pointerdown', onPress, { capture: true, signal: off.signal });
  return panels;
}

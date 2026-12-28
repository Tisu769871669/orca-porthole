// 三个面板共用的外壳：贴在工具栏上沿、靠输入框右边，正好盖住发送键，不留半个。开的时候浮上来，关的时候淡出。
import { createBoard } from './board.js';
import { createClock } from './clock.js';
import { createPen } from './pen.js';

export const PANEL_CSS = `
  .pop { position: absolute; pointer-events: none; color: var(--ink); background: var(--surface); font-size: 13px; line-height: 1.6; overflow: auto; scrollbar-width: none; overscroll-behavior: contain; border-radius: var(--pop-round); box-shadow: var(--pop-shadow);
    opacity: 0; transform: translateY(8px); visibility: hidden; transition: opacity 120ms linear, transform 120ms linear, visibility 0s 120ms; }
  .pop.open { pointer-events: auto; opacity: 1; transform: none; visibility: visible; transition: opacity var(--time-calm) var(--ease), transform var(--time-calm) var(--ease); }
  .pop::-webkit-scrollbar { display: none; }
  button { all: unset; cursor: pointer; -webkit-tap-highlight-color: transparent; }
  button:disabled { cursor: default; }
  .pop .wrong { position: relative; z-index: 4; color: var(--fail); font-size: 12px; margin: 0; }
  .pop .wrong:empty { display: none; }
`;

/** 摆好位置。工具栏那一行留在外面，还点得着。 */
export function layPanel(ctx, box, wide, out = 6) {
  const { frame, pane, kind } = ctx.place;
  if (!frame) return;
  const width = Math.min(wide, pane.width - 20);
  const right = Math.min(frame.left + frame.width - 7 + out, pane.width - 10);
  const floor = kind === 'input' ? frame.top + frame.height - 47 : frame.top - 8;
  Object.assign(box.style, { width: `${width}px`, left: `${Math.round(Math.max(10, right - width))}px`, bottom: `${Math.round(pane.height - floor)}px`, maxHeight: `${Math.max(140, Math.round(floor - 16))}px` });
}

/**
 * 面板里的一块画。开着才有画布和 WebGL，关上以后还掉。
 * @param programs 着色器；@param aims、rest、tau 同 createClock
 * @param paint (g, 宽, 高, { pen, live, dt, now, time, asleep, board })，live 是着色器编好了没有，没编好就画静态的；asleep 时直接画结果
 * @param margin 画布比 host 四边各多出多少，放光晕用
 */
export function createView(ctx, host, { programs, aims = () => ({}), rest = () => 0, tau, paint, margin = 0 }) {
  let board = null;
  let pen = null;
  let clock = null;
  let live = false;
  let asleep = false;

  const over = () => (typeof margin === 'function' ? margin() : margin);
  function draw(dt = 0) {
    if (!board || !host.clientWidth) return;
    const m = over();
    board.fit(-m, -m, host.clientWidth + m * 2, host.clientHeight + m * 2);
    paint(board.wipe(), board.width, board.height, { pen, live, dt, asleep: asleep || ctx.motion === 'still', now: clock.now, time: clock.time, board });
  }
  function watch() {
    if (!pen || live) return;
    const names = Object.keys(programs);
    if (names.some((name) => pen.failed(name))) return;
    if (names.every((name) => pen.ready(name))) { live = true; clock.poke(); draw(); } else ctx.after(50, watch);
  }
  return {
    get open() { return Boolean(board); },
    get now() { return clock?.now ?? {}; },
    /** @param from 从哪些数开始滑，比如额度从满的转到剩下的 */
    show(from = {}) {
      if (board) return;
      board = createBoard(ctx, '2d', host);
      pen = createPen(ctx, programs);
      live = false;
      clock = createClock(ctx, { aims, rest: () => (live ? rest() : 0), tau, draw });
      if (ctx.motion !== 'still' && !asleep) Object.assign(clock.now, from);
      if (asleep) clock.sleep(true);
      clock.poke();
      draw();
      ctx.after(20, watch);
    },
    hide() {
      if (!board) return;
      clock.sleep(true);
      board.drop();
      pen.dispose();
      board = pen = clock = null;
    },
    poke: () => clock?.poke(),
    draw: () => draw(0),
    replay(from) { if (clock && ctx.motion !== 'still') { Object.assign(clock.now, from); clock.poke(); } },
    sleep(value) { asleep = value; clock?.sleep(value); },
  };
}

/** 开和关：box 的样子、画的开始和收掉一起管。 */
export function createDoor(ctx, box, view, onOpen = () => {}) {
  ctx.root.host.style.zIndex = '5'; // 盖过读数条、伙伴这些一直在的
  let open = false;
  let stop = null;
  return {
    get open() { return open; },
    set(value) {
      if (value === open) return;
      open = value;
      stop?.();
      stop = null;
      box.classList.toggle('open', open);
      if (open) onOpen();
      else if (view) stop = ctx.after(160, () => view.hide());
    },
  };
}

// 只有自己那一块大小的画布。ctx.canvas 总是铺满整个挂载位；场景里每帧要重画的只是一条水面、一块板，
// 所以自己摆：宽高按屏幕的整像素取，边缘对齐，缩放 125%、150% 时细线才不发虚。
export const MAX_SCALE = 2;
/** 换皮肤漫开那一下有多久。要等显卡的活（建 WebGL、编着色器、还显存）都放到它后面。 */
export const CALM_MS = 720;
export const later = (ctx, fn) => ctx.root.host.ownerDocument.defaultView.setTimeout(fn, CALM_MS + 180);
export const scaleOf = (ctx) => Math.min(ctx.root.host.ownerDocument.defaultView.devicePixelRatio || 1, MAX_SCALE);

export function createBoard(ctx, type = '2d', parent = ctx.root) {
  const node = ctx.el('canvas', { 'aria-hidden': 'true' });
  node.style.cssText = 'position:absolute;pointer-events:none;';
  parent.append(node);
  const board = {
    node, g: type === '2d' ? node.getContext('2d') : null, x: 0, y: 0, width: 0, height: 0, scale: 0, W: 0, H: 0,
    /** 摆到 (x, y)，大小 w × h，单位 CSS 像素，会微调到整像素。@returns 大小变了没有（变了画布就空了，要重画） */
    fit(x, y, w, h) {
      const scale = scaleOf(ctx);
      const snap = (v) => Math.round(v * scale) / scale;
      const [W, H] = [Math.max(1, Math.round(w * scale)), Math.max(1, Math.round(h * scale))];
      Object.assign(board, { x: snap(x), y: snap(y), width: W / scale, height: H / scale, scale, W, H });
      Object.assign(node.style, { left: `${board.x}px`, top: `${board.y}px`, width: `${board.width}px`, height: `${board.height}px` });
      const changed = node.width !== W || node.height !== H;
      if (changed) { node.width = W; node.height = H; }
      return changed;
    },
    /** 擦干净，坐标换成 CSS 像素。 */
    wipe() {
      board.g.setTransform(1, 0, 0, 1, 0, 0);
      board.g.clearRect(0, 0, node.width, node.height);
      board.g.setTransform(board.scale, 0, 0, board.scale, 0, 0);
      return board.g;
    },
    /** 最细的一条实线该多宽：整数个屏幕像素。 */
    get hair() { return Math.max(1, Math.round(board.scale)) / board.scale; },
    snap: (v) => { const k = board.scale || scaleOf(ctx); return Math.round(v * k) / k; },
    drop() { node.remove(); later(ctx, () => { node.width = node.height = 0; }); }, // 显存主动还，但还的那一下要等显卡，放到漫开以后
  };
  return board;
}

/** 窗口拖到另一块缩放不同的屏幕时，尺寸可能一点没变，画布却要换清晰度。 */
export function watchScale(ctx, changed) {
  const win = ctx.root.host.ownerDocument.defaultView;
  const wait = () => ctx.on(win.matchMedia(`(resolution: ${win.devicePixelRatio}dppx)`), 'change', () => { wait(); changed(); }, { once: true });
  wait();
}

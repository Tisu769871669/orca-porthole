// 用一下 WebGL，确认换皮肤时显卡上下文也收走。
export default {
  slot: 'window',
  css: 'canvas { opacity: 0.4; }',
  mount(ctx) {
    const { g } = ctx.canvas('webgl');
    ctx.after(50, () => { g?.clearColor(0, 0, 0, 0); g?.clear(g.COLOR_BUFFER_BIT); });
    ctx.on(window, 'resize', () => {});
    return {};
  },
};

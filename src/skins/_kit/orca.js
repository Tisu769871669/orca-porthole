/** 发送键没挪成（被列表盖住、对话区太窄），还在工具栏里：返回它的中心，画跟着它走；挪成了或者没有发送键，返回 null。 */
export function stayed({ home, kind, bent }) {
  return kind === 'input' && home && !bent ? { x: home.left + home.width / 2, y: home.top + home.height / 2 } : null;
}

/** 把发送键的中心挪到 (x, y)，输入的字右边让出 inset。没有发送键（等你批准）时不用挪。 */
export function moveSend(ctx, x, y, inset = 0) {
  const { home, kind } = ctx.place;
  if (kind !== 'input' || !home) return;
  ctx.bend({ x: x - home.left - home.width / 2, y: y - home.top - home.height / 2, inset });
}

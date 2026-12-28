// 笔直接画在自己那块画布上时才用得到的两样。只有主画面引用它，面板不带。

/** 只重画这几块 [左, 上, 右, 下]（CSS 像素），别处留着上一张的。没给就是整张。交给 pen.draw 的 go。 */
export const only = (boxes, scale) => boxes && ((gl, W, H) => {
  gl.enable(gl.SCISSOR_TEST);
  for (const [x0, y0, x1, y1] of boxes) {
    const [left, top, right, foot] = [Math.max(0, Math.floor(x0 * scale)), Math.max(0, Math.floor(y0 * scale)), Math.min(W, Math.ceil(x1 * scale)), Math.min(H, Math.ceil(y1 * scale))];
    if (right <= left || foot <= top) continue;
    gl.scissor(left, H - foot, right - left, foot - top);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  gl.disable(gl.SCISSOR_TEST);
});

/** 借笔自己那块画布，一条一条画了贴到另一块板上，两块一样宽。画完笔那块上面是乱的，要马上整张重画。 */
export function paste(pen, board, name, w, values) {
  const { canvas } = pen;
  const { scale } = board;
  const H = Math.round(board.height * scale);
  const g = board.wipe();
  for (let top = 0; top < H; top += canvas.height) {
    const tall = Math.min(canvas.height, H - top);
    if (!pen.draw(name, w, tall / scale, scale, { ...values, Y0: values.Y0 + top / scale })) return;
    g.drawImage(canvas, 0, canvas.height - tall, canvas.width, tall, 0, top / scale, board.width, tall / scale);
  }
}

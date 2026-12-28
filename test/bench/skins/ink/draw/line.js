// 铺满整个窗口、从侧栏底下穿过去的一片“海”，一直在动；用来验证失焦就停、换皮肤时画布和显卡资源都还回去。
export default {
  slot: 'backdrop',
  mount(ctx, first) {
    ctx.hide('window-back', 'chat-back', 'input-back', 'input-frame');
    const board = ctx.canvas('2d');
    const stamp = ctx.image('dot.png');
    if (ctx.bytes('seed.bin').join() !== '0,255,128,7') throw new Error('二进制素材走了样');
    let view = first;
    let clock = 0;
    // 发送键挪到输入框右上角、骑在线上。照 home（原位）算，不照 send 算，不然会越挪越远。
    const bend = () => {
      const { frame, home, kind } = ctx.place;
      if (kind === 'input' && home) ctx.bend({ x: frame.left + frame.width - 40 - home.left, y: frame.top - 16 - home.top, inset: 56 });
    };
    bend();
    const paint = () => {
      const { g, width, height } = board;
      const { frame } = ctx.place;
      g.fillStyle = ctx.tokens.surface;
      g.fillRect(0, 0, width, height);
      if (!frame) return;
      g.fillStyle = ctx.tokens.glow;
      g.beginPath();
      g.moveTo(0, height);
      for (let x = 0; x <= width; x += 8) g.lineTo(x, frame.top + 6 + Math.sin(x / 40 + clock / 600) * 4);
      g.lineTo(width, height);
      g.fill();
      g.fillStyle = ctx.tokens.seal;
      g.fillRect(frame.left, frame.top, (frame.width * view.level) / 100, 2);
      g.drawImage(stamp, 12, frame.top + 12, 16, 16);
    };
    ctx.animate((now) => { clock = now; paint(); }, { fps: 30 });
    return { update(next) { view = next; paint(); }, place() { bend(); paint(); }, recolor: paint };
  },
};

// 启明的额度：星空双环。着色器没编好之前，先是两道细弧和中间一颗星，位置和大小一样。
import { quotaPanel } from '../../_kit/quota.js';
import { TAU } from '../../_kit/math.js';
import { FONTS } from '../lib/fonts.js';
import { palette } from '../lib/palette.js';
import { RING, RING_SIZE, createRing, ringColors } from '../lib/ring.js';
import { drawStar } from '../lib/star.js';

const SIZE = 176;

/** 静态的照这一页的数直接画，不看动画走到哪：没有 WebGL 的机器一直是它，翻页也得跟着变。 */
function still(g, w, rings, p) {
  const k = w / 208;
  g.lineCap = 'round';
  for (const [i, r] of [74, 51].entries()) {
    if (i && rings.length === 1) continue; // 只有一个窗口就画一圈
    g.lineWidth = 0.8;
    g.strokeStyle = p.faint;
    g.globalAlpha = 0.6;
    g.beginPath();
    g.arc(w / 2, w / 2, r * k, 0, TAU);
    g.stroke();
    if (!rings[i]?.left) continue;
    g.lineWidth = 2;
    g.strokeStyle = p.accent;
    g.globalAlpha = 0.9;
    g.beginPath();
    g.arc(w / 2, w / 2, r * k, -TAU / 4, -TAU / 4 + TAU * rings[i].left / 100);
    g.stroke();
  }
  g.globalAlpha = 1;
  drawStar(g, w / 2, w / 2, 15 * k, rings.some((ring) => ring.left !== null) ? p.star : p.faint);
}

export default quotaPanel({
  fonts: FONTS,
  css: '.dial canvas { transform: translateZ(0); }',
  dial(ctx, view) {
    const ring = createRing();
    return {
      programs: { ring: RING },
      margin: (SIZE * RING_SIZE - 200) / 2,
      rest: () => (ring.moving ? 48 : ctx.motion === 'lively' ? 12 : 0),
      open(view) { ring.aim(view.rings); if (ctx.motion === 'still') ring.settle(); else ring.enter(); },
      tell(view, moved) { ring.aim(view.rings); if (moved) ring.swap(); else ring.flow(); },
      paint(g, w, h, { pen, live, dt, asleep, board }) {
        if (asleep) ring.settle(); else if (live) ring.step(dt);
        if (!live) { still(g, w, view().rings, palette(ctx.sky)); return; }
        pen.onto(g, 'ring', 0, 0, w, h, board.scale, ring.values(Math.round(w * board.scale), ringColors(ctx.sky)));
      },
    };
  },
});

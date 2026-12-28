// 远山的额度：两个圆相，外圈每周、里圈五小时。墨画到哪，就还剩多少；读不到的那个只剩一圈水痕。
import { quotaPanel } from '../../_kit/quota.js';
import { TAU } from '../../_kit/math.js';
import { BRUSH, brushInk } from '../lib/brush.js';
import { FONTS } from '../lib/fonts.js';
import { GLYPHS } from '../lib/glyphs.js';
import { paper } from '../lib/hills.js';
import { palette, penColor } from '../lib/palette.js';

export default quotaPanel({
  fonts: FONTS,
  css: `.who { font-size: 18px; font-weight: 400; } .tabs button { font: 14px/28px var(--font-label); border-radius: 0; } .tabs button[aria-selected=true] { background: linear-gradient(var(--ink), var(--ink)) bottom / 100% 1.5px no-repeat; }
    dt, .foot { font-family: var(--font-label); font-size: 13.5px; } .num.low b, .num.low em, .low > b { color: var(--low); }`,
  dial(ctx, view) {
    const now = () => { const { rings } = view(); return { long: rings[0]?.left ?? 0, short: rings[1]?.left ?? 0 }; };
    return {
      programs: { brush: BRUSH }, aims: now, tau: { long: 0.3, short: 0.3 }, from: () => ({ long: 0, short: 0 }),
      paint(g, w, h, { pen, live, now: at, board }) {
        const p = palette(ctx.sky);
        const [cx, cy] = [w / 2, h / 2];
        const [long, short] = view().rings;
        g.canvas.closest?.('.pop')?.style.setProperty('background-image', `url(${paper(g.canvas.ownerDocument, p)})`);
        const rings = [[w * 0.405, w * 0.062, long ? at.long : 0, 1], [w * 0.225, w * 0.046, short ? at.short : 0, short || !long ? 1 : 0]];
        if (live) {
          pen.onto(g, 'brush', 0, 0, w, h, board.scale, { DK: p.dark, L1: [cx, cy, ...rings[0].slice(0, 2)], L2: [cx, cy, rings[1][3] ? rings[1][0] : 0, rings[1][1]], Q: [rings[0][2] / 100, rings[1][2] / 100, 1, 0], ...brushInk(p) });
        } else {
          g.strokeStyle = penColor(p);
          g.lineCap = 'round';
          for (const [r, half, value, there] of rings) {
            if (!there) continue;
            g.globalAlpha = 0.12; g.lineWidth = 1; g.beginPath(); g.arc(cx, cy, r, 0, TAU); g.stroke();
            if (value > 0) { g.globalAlpha = 0.85; g.lineWidth = half * 1.4; g.beginPath(); g.arc(cx, cy, r, -TAU / 4, -TAU / 4 + TAU * value / 100); g.stroke(); }
          }
          g.globalAlpha = 1;
        }
        // 中间一个朱砂的“余”
        g.save();
        g.translate(cx, cy);
        g.scale(0.22, 0.22);
        g.fillStyle = p.g.seal;
        g.globalAlpha = long || short ? 1 : 0.4;
        g.fill(new Path2D(GLYPHS.left));
        g.restore();
      },
    };
  },
});

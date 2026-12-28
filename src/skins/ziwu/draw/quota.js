// 子午的额度：一只表盘两根针。长针走每周，短针走五小时，走过的刻度亮着。读不到的那根针不画，刻度全暗。
import { quotaPanel } from '../../_kit/quota.js';
import { TAU } from '../../_kit/math.js';
import { FONTS } from '../lib/fonts.js';
import { palette } from '../lib/palette.js';
import { PLATE, dialValues, stillPlate } from '../lib/plate.js';

const SHADE = 16; // 表盘外面留给影子的一圈
const angle = (value) => -TAU / 4 + value / 100 * TAU;

export default quotaPanel({
  fonts: FONTS,
  out: 12,
  hands: (t) => [t('长针', 'Long hand'), t('短针', 'Short hand')],
  css: '.who { font-size: 17px; font-weight: 400; } .tabs button { border-radius: 0; } .tabs button[aria-selected=true] { background: linear-gradient(var(--accent), var(--accent)) bottom / 100% 1.5px no-repeat; }',
  dial(ctx, view) {
    const now = () => { const { rings } = view(); return { long: rings[0]?.left ?? 0, short: rings[1]?.left ?? 0 }; };
    return {
      programs: { plate: PLATE }, margin: SHADE, aims: now, tau: { long: 0.3, short: 0.3 }, from: () => ({ long: 100, short: 100 }),
      paint(g, w, h, { pen, live, now: at, board }) {
        const p = palette(ctx.sky);
        const c = p.g;
        const [cx, cy, R] = [w / 2, h / 2, Math.min(w, h) / 2 - 4 - SHADE];
        const r = R - 9;
        const [long, short] = view().rings;
        const lead = short?.left != null ? at.short : at.long;
        if (live) pen.onto(g, 'plate', 0, 0, w, h, board.scale, dialValues(p, cx, cy, R, angle(lead)));
        else stillPlate(g, { dial: { x: cx, y: cy, R } }, p, { box: false, angle: angle(lead) });
        g.save();
        g.translate(cx, cy);
        for (const [ring, value, reach, size] of [[long, at.long, r - 2, 7], [short, at.short, r * 0.62, 5.5]]) {
          if (!ring && reach < r - 2) continue;
          const known = ring?.left != null;
          for (let i = 0; i < 100; i += 1) {
            const a = angle(i);
            const big = i % 25 === 0;
            const on = known && i <= value;
            const tall = big ? size + 3 : size;
            g.strokeStyle = on ? (ring.low ? c.lamp : c.hand) : c.tick;
            g.globalAlpha = on ? 0.95 : 0.34;
            g.lineWidth = big ? 1.4 : 1;
            g.beginPath(); g.moveTo(Math.cos(a) * reach, Math.sin(a) * reach); g.lineTo(Math.cos(a) * (reach - tall), Math.sin(a) * (reach - tall)); g.stroke();
          }
        }
        g.globalAlpha = 1;
        g.fillStyle = p.text2;
        g.font = '300 12px "Suite Spectral", Georgia, serif';
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        for (const v of [25, 50, 75]) g.fillText(v, Math.cos(angle(v)) * (r - 20), Math.sin(angle(v)) * (r - 20) + 1);
        const hand = (value, length, wide, color) => {
          g.save();
          g.rotate(angle(value));
          g.shadowColor = 'rgb(0 0 0 / 0.45)';
          g.shadowBlur = 5 * board.scale;
          g.shadowOffsetY = 2 * board.scale;
          g.fillStyle = color;
          g.beginPath(); g.moveTo(-14, 0); g.lineTo(-3, -wide); g.lineTo(length - 12, -wide * 0.62); g.lineTo(length, 0); g.lineTo(length - 12, wide * 0.62); g.lineTo(-3, wide); g.closePath(); g.fill();
          g.shadowColor = 'transparent';
          g.fillStyle = 'rgb(255 255 255 / 0.26)';
          g.beginPath(); g.moveTo(-12, 0); g.lineTo(-3, -wide); g.lineTo(length - 12, -wide * 0.62); g.lineTo(length, 0); g.closePath(); g.fill();
          g.restore();
        };
        if (long?.left != null) hand(at.long, r - 10, 2.5, c.hand);
        if (short?.left != null) hand(at.short, r * 0.62 - 8, 3.5, c.edge);
        g.fillStyle = c.edge;
        g.beginPath(); g.arc(0, 0, 5, 0, TAU); g.fill();
        g.fillStyle = p.bg;
        g.beginPath(); g.arc(0, 0, 1.8, 0, TAU); g.fill();
        g.restore();
      },
    };
  },
});

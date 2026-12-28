// 子午的推理强度：一架望远镜。倍率越高，看得越细，同一颗土星从毛边的光点到看清光环的缝。有几档刻几档。
import { morph } from '../../_kit/morph.js';
import { createDoor, createView, layPanel, PANEL_CSS } from '../../_kit/panel.js';
import { watchScale } from '../../_kit/board.js';
import { useFonts } from '../../_kit/fonts.js';
import { TAU, alpha } from '../../_kit/math.js';
import { FONTS } from '../lib/fonts.js';
import { palette } from '../lib/palette.js';
import { PLATE, dialValues, stillPlate } from '../lib/plate.js';
import { SATURN } from '../lib/saturn.js';

const WIDE = 344;
const TALL = 232;
const [X, R] = [122, 96];
const ARC = 1.96;

export default {
  slot: 'pane',
  css: `${PANEL_CSS}
    .pop { height: ${TALL}px; overflow: hidden; }
    .tube { position: absolute; inset: 0; }
    h3 { position: absolute; right: 20px; top: 14px; margin: 0; text-align: right; font: 400 13px/1.4 var(--font-label); }
    h3 small { display: block; font-size: 12px; color: var(--ink-2); }
    .stops button { position: absolute; height: 28px; line-height: 28px; padding: 0 8px; transform: translateY(-50%); color: var(--ink-2); font-size: 14px; font-family: var(--font-label); white-space: nowrap; }
    .stops button:hover, .stops [data-aim] { color: var(--strong); }
    .stops [aria-checked=true] { color: var(--accent); }
    .stops [data-aim]:not([aria-checked=true])::after { content: ''; position: absolute; left: 8px; right: 8px; bottom: 3px; height: 1px; background: var(--strong); }
    .none { position: absolute; right: 20px; bottom: 14px; margin: 0; color: var(--ink-2); max-width: 116px; text-align: right; line-height: 1.5; }
    .pop .wrong { position: absolute; right: 16px; bottom: 12px; max-width: 120px; text-align: right; }
  `,
  mount(ctx, first) {
    let view = first;
    const tube = ctx.el('div.tube', { 'aria-hidden': 'true' });
    const title = ctx.el('h3');
    const stops = ctx.el('div.stops', { role: 'radiogroup' });
    const none = ctx.el('p.none');
    const wrong = ctx.el('p.wrong');
    const box = ctx.el('section.pop', { role: 'dialog' }, tube, title, stops, none, wrong);
    ctx.root.append(box);

    const share = (i) => (view.stops.length > 1 ? i / (view.stops.length - 1) : 0.5);
    const angle = (i) => ARC / 2 - ARC * share(i); // 越往上越强
    const aim = () => { const at = view.stops.findIndex((stop) => stop.value === view.aim); return view.stops.length ? share(at < 0 ? view.at ?? 0 : at) : 0; };
    const scene = createView(ctx, tube, {
      programs: { plate: PLATE, saturn: SATURN }, aims: () => ({ e: aim() }), tau: { e: 0.26 },
      paint(g, w, h, { pen, live, now, board }) {
        const p = palette(ctx.sky);
        const c = p.g;
        const y = h / 2;
        const hand = ARC / 2 - ARC * now.e;
        if (live) {
          pen.onto(g, 'plate', 0, 0, w, h, board.scale, dialValues(p, X, y, R, hand));
          pen.onto(g, 'saturn', X - R, y - R, R * 2, R * 2, board.scale, { DK: 1, E: [now.e, R, R, R - 8] });
        } else {
          stillPlate(g, { dial: { x: X, y, R } }, p, { box: false, angle: hand });
          const glow = g.createRadialGradient(X, y, 0, X, y, R - 8);
          for (const [stop, color] of [[0, '#e9d3a4'], [0.04 + now.e * 0.2, '#a68a5c'], [0.1 + now.e * 0.24, '#141a2a'], [1, '#05070d']]) glow.addColorStop(stop, color);
          g.fillStyle = glow;
          g.beginPath(); g.arc(X, y, R - 8, 0, TAU); g.fill();
        }
        g.save();
        g.translate(X, y);
        g.strokeStyle = c.tick;
        const parts = Math.max(1, view.stops.length - 1);
        const fine = Math.max(1, Math.round(40 / parts));
        for (let i = 0; i <= parts * fine; i += 1) {
          const a = -ARC / 2 + ARC * i / (parts * fine);
          const big = i % fine === 0;
          g.lineWidth = 1;
          g.globalAlpha = big ? 0.9 : 0.4;
          g.beginPath(); g.moveTo(Math.cos(a) * (R + 4), Math.sin(a) * (R + 4)); g.lineTo(Math.cos(a) * (R + (big ? 13 : 8)), Math.sin(a) * (R + (big ? 13 : 8))); g.stroke();
        }
        g.globalAlpha = 1;
        g.rotate(hand);
        g.fillStyle = c.hand;
        g.beginPath(); g.moveTo(R + 3, 0); g.lineTo(R - 11, -5); g.lineTo(R - 11, 5); g.closePath(); g.fill();
        g.strokeStyle = p.bg;
        g.lineWidth = 0.8;
        g.stroke();
        g.restore();
        // 目镜里的十字丝
        g.strokeStyle = alpha('#ffebc8', 0.2);
        g.lineWidth = 0.8;
        g.beginPath();
        for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) { g.moveTo(X + dx * (R - 9), y + dy * (R - 9)); g.lineTo(X + dx * (R - 24), y + dy * (R - 24)); }
        g.stroke();
      },
    });
    const free = useFonts(ctx, FONTS);
    const door = createDoor(ctx, box, scene, () => scene.show());
    ctx.on(stops, 'click', (event) => { const id = event.target.closest('[data-pick]')?.dataset.pick; if (id) ctx.do.pick(id); });
    ctx.on(stops, 'pointerover', (event) => { const id = event.target.closest('[data-pick]')?.dataset.pick; if (id && id !== view.aim) ctx.do.aim(id); });
    const lay = () => {
      layPanel(ctx, box, WIDE, 12);
      [...stops.children].forEach((node, i) => Object.assign(node.style, { left: `${X + Math.cos(angle(i)) * (R + 20) - 6}px`, top: `${TALL / 2 + Math.sin(angle(i)) * (R + 20)}px` }));
    };
    watchScale(ctx, () => scene.draw());
    return {
      update(next) {
        view = next;
        if (next.open) {
          const { words } = next;
          box.setAttribute('aria-label', words.title);
          title.replaceChildren(words.title, ...(next.model ? [ctx.el('small', { text: next.model })] : []));
          morph(stops, next.stops.map((stop, i) => ctx.el('button', { type: 'button', role: 'radio', text: stop.label + (next.busy === stop.value ? ' …' : ''), 'data-pick': stop.value, 'aria-checked': String(i === next.at), 'data-aim': stop.value === next.aim })));
          none.textContent = next.stops.length ? '' : words.none;
          wrong.textContent = next.error ?? '';
          lay();
          scene.poke();
        }
        door.set(next.open);
      },
      place() { if (view.open) lay(); scene.draw(); },
      recolor() { scene.draw(); },
      sleep(value) { scene.sleep(value); },
      unmount() { scene.hide(); free(); },
    };
  },
};

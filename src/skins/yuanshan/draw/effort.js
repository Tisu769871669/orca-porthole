// 远山的推理强度：墨从清到焦，一笔下来，写到哪就是哪一档。有几档分几段。
import { morph } from '../../_kit/morph.js';
import { createDoor, createView, layPanel, PANEL_CSS } from '../../_kit/panel.js';
import { watchScale } from '../../_kit/board.js';
import { useFonts } from '../../_kit/fonts.js';
import { alpha, mix } from '../../_kit/math.js';
import { BRUSH, brushInk } from '../lib/brush.js';
import { FONTS } from '../lib/fonts.js';
import { paper } from '../lib/hills.js';
import { palette, penColor } from '../lib/palette.js';

const WIDE = 420;
const TALL = 176;
const PAD = 0.1;
const FIVE = ['清', '淡', '重', '浓', '焦']; // 墨分五色

export default {
  slot: 'pane',
  css: `${PANEL_CSS}
    .pop { height: ${TALL}px; overflow: hidden; }
    .ink { position: absolute; inset: 0; }
    h3 { position: absolute; left: 20px; top: 12px; margin: 0; font: 400 15px/1.4 var(--font-label); }
    h3 small { font: 500 15px var(--font-number); color: var(--ink-2); margin-left: 8px; }
    .stops button { position: absolute; top: 34px; bottom: 0; width: var(--wide); margin-left: calc(var(--wide) / -2); }
    .stops span { position: absolute; left: 0; right: 0; bottom: 14px; text-align: center; font: 14px/1.3 var(--font-label); color: var(--ink-2); white-space: nowrap; }
    .stops i { display: block; font-style: normal; font-size: 20px; color: var(--ink); }
    .stops button:hover span, .stops [data-aim] span { color: var(--strong); }
    .stops [data-aim]:not([aria-checked=true]) span::after { content: ''; position: absolute; left: 50%; bottom: -4px; width: 16px; height: 1.5px; margin-left: -8px; background: var(--ink-2); }
    .stops [aria-checked=true] span, .stops [aria-checked=true] i { color: var(--hot); }
    .none { position: absolute; left: 20px; bottom: 16px; margin: 0; color: var(--ink-2); }
    .pop .wrong { position: absolute; right: 20px; top: 14px; max-width: 230px; text-align: right; }
  `,
  mount(ctx, first) {
    let view = first;
    const ink = ctx.el('div.ink', { 'aria-hidden': 'true' });
    const title = ctx.el('h3');
    const stops = ctx.el('div.stops', { role: 'radiogroup' });
    const none = ctx.el('p.none');
    const wrong = ctx.el('p.wrong');
    const box = ctx.el('section.pop', { role: 'dialog' }, ink, title, stops, none, wrong);
    ctx.root.append(box);
    const share = (i) => (view.stops.length > 1 ? i / (view.stops.length - 1) : 0.5);
    const aim = () => { const at = view.stops.findIndex((stop) => stop.value === view.aim); return view.stops.length ? share(at < 0 ? view.at ?? 0 : at) : 0; };
    const scene = createView(ctx, ink, {
      programs: { brush: BRUSH }, aims: () => ({ e: aim() }), tau: { e: 0.2 },
      paint(g, w, h, { pen, live, now, board }) {
        const p = palette(ctx.sky);
        const pad = w * PAD;
        const [from, to, y] = [pad - 20, w - pad + 20, 74];
        const end = (pad + (w - pad * 2) * now.e + 20 - from) / (to - from);
        if (live) { pen.onto(g, 'brush', 0, 0, w, h, board.scale, { DK: p.dark, L1: [from, y, to, 22], L2: [0, 0, 0, 0], Q: [view.stops.length ? end : 0, 0, 0, 0], ...brushInk(p) }); return; }
        if (!view.stops.length) return;
        const wash = g.createLinearGradient(from, 0, to, 0);
        wash.addColorStop(0, alpha(penColor(p), 0.14));
        wash.addColorStop(1, alpha(penColor(p), 0.92));
        g.fillStyle = wash;
        g.beginPath(); g.roundRect(from, y - 16, (to - from) * end, 32, [5, 14, 12, 7]); g.fill();
      },
    });
    const free = useFonts(ctx, FONTS);
    const door = createDoor(ctx, box, scene, () => scene.show({ e: 0 }));
    ctx.on(stops, 'click', (event) => { const id = event.target.closest('[data-pick]')?.dataset.pick; if (id) ctx.do.pick(id); });
    ctx.on(stops, 'pointerover', (event) => { const id = event.target.closest('[data-pick]')?.dataset.pick; if (id && id !== view.aim) ctx.do.aim(id); });
    const back = () => { box.style.backgroundImage = `url(${paper(ctx.root.host.ownerDocument, palette(ctx.sky))})`; };
    const lay = () => {
      layPanel(ctx, box, WIDE);
      const width = Math.min(WIDE, ctx.place.pane.width - 20);
      stops.style.setProperty('--wide', `${view.stops.length > 1 ? Math.min(width * (1 - PAD * 2) / (view.stops.length - 1), 110) : 200}px`);
      [...stops.children].forEach((node, i) => { node.style.left = `${mix(PAD, 1 - PAD, share(i)) * width}px`; });
    };
    watchScale(ctx, () => scene.draw());
    return {
      update(next) {
        view = next;
        if (next.open) {
          const { words } = next;
          box.setAttribute('aria-label', words.title);
          title.replaceChildren(words.title, ...(next.model ? [ctx.el('small', { text: next.model })] : []));
          morph(stops, next.stops.map((stop, i) => ctx.el('button', { type: 'button', role: 'radio', 'data-pick': stop.value, 'aria-checked': String(i === next.at), 'data-aim': stop.value === next.aim },
            ctx.el('span', {}, ctx.t(ctx.el('i', { text: FIVE[Math.round(share(i) * 4)], 'aria-hidden': 'true' }), ''), stop.label + (next.busy === stop.value ? ' …' : '')))));
          none.textContent = next.stops.length ? '' : words.none;
          wrong.textContent = next.error ?? '';
          back();
          lay();
          scene.poke();
        }
        door.set(next.open);
      },
      place() { if (view.open) lay(); scene.draw(); },
      recolor() { back(); scene.draw(); },
      sleep(value) { scene.sleep(value); },
      unmount() { scene.hide(); free(); },
    };
  },
};

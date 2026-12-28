// 启明的推理强度：日出。想得越深，太阳升得越高，天也越亮。有几档画几档。
import { morph } from '../../_kit/morph.js';
import { createDoor, createView, layPanel, PANEL_CSS } from '../../_kit/panel.js';
import { watchScale } from '../../_kit/board.js';
import { TAU, alpha, mix, mixPalette, ss } from '../../_kit/math.js';
import { TABLE } from '../lib/palette.js';
import { SEA, seaColors, stillSea } from '../lib/sea.js';

const WIDE = 440;
const TALL = 236;
const PAD = 0.115;     // 第一档和最后一档离边多远
const LINE = 0.64;     // 海平线在多高

/** 从深夜、拂晓一路亮到白昼。这块天不跟着皮肤的天色走，它自己就是一场日出。 */
function skyFor(e) {
  const [night, dawn, bright, day] = [TABLE.dark.night, TABLE.dark.dawn, TABLE.light.dawn, TABLE.light.day];
  if (e < 0.5) return mixPalette(night, dawn, ss(0, 1, e * 2));
  return { ...(e < 0.74 ? mixPalette(dawn, bright, ss(0.5, 0.74, e)) : mixPalette(bright, day, ss(0.74, 1, e))), dark: 1 - ss(0.5, 0.74, e) };
}

export default {
  slot: 'pane',
  css: `${PANEL_CSS}
    .pop { overflow: hidden; height: ${TALL}px; --on: #ffffff; --off: rgb(255 255 255 / 0.78); --title: rgb(255 255 255 / 0.88); }
    .pop.bright { --on: #08222e; --off: #24495a; --title: #1c3a48; }
    .sky { position: absolute; inset: 0; border-radius: inherit; overflow: hidden; }
    h3 { position: absolute; left: 18px; top: 14px; margin: 0; font-size: 13px; line-height: 1.4; font-weight: 500; color: var(--title); transition: color var(--time-calm); }
    h3 small { font-size: 12.5px; font-weight: 400; margin-left: 8px; opacity: 0.85; }
    .stops button { position: absolute; top: 0; bottom: 0; width: var(--wide); margin-left: calc(var(--wide) / -2); }
    .stops span { position: absolute; left: 0; right: 0; bottom: 14px; height: 34px; line-height: 34px; text-align: center; font-size: 13.5px; white-space: nowrap; color: var(--off); transition: color var(--time-calm); }
    .stops [aria-checked=true] span { color: var(--on); font-weight: 600; }
    .stops button:hover span, .stops [data-aim] span { color: var(--on); }
    .stops [data-aim]:not([aria-checked=true]) span::after { content: ''; position: absolute; left: 50%; bottom: 3px; width: 14px; height: 1.5px; margin-left: -7px; border-radius: 1px; background: var(--on); }
    .none, .wrong { position: absolute !important; left: 18px; right: 18px; bottom: 18px; margin: 0; color: var(--off) !important; font-size: 13px !important; }
    .wrong { bottom: 50px; }
  `,
  mount(ctx, first) {
    let view = first;
    const sky = ctx.el('div.sky');
    const title = ctx.el('h3');
    const stops = ctx.el('div.stops', { role: 'radiogroup' });
    const none = ctx.el('p.none');
    const wrong = ctx.el('p.wrong');
    const box = ctx.el('section.pop', { role: 'dialog' }, sky, title, stops, none, wrong);
    ctx.root.append(box);

    const share = (i) => (view.stops.length > 1 ? i / (view.stops.length - 1) : 0.5);
    /** 太阳停在键盘指着的那一档：先看看，回车才定。 */
    const aim = () => { const at = view.stops.findIndex((stop) => stop.value === view.aim); return view.stops.length ? share(at < 0 ? view.at ?? 0 : at) : 0; };

    const scene = createView(ctx, sky, {
      programs: { sea: SEA }, aims: () => ({ e: aim() }), tau: { e: 0.24 }, rest: () => (ctx.motion === 'lively' ? 12 : 0),
      paint(g, w, h, { pen, live, now, time, board }) {
        const { e } = now;
        const p = skyFor(e);
        const bright = 1 - p.dark;
        const line = board.snap(h * LINE);
        const pad = w * PAD;
        const at = (u) => [pad + (w - pad * 2) * u, line - 4 - u * (line - 62) * 0.92];
        const [x, y] = at(e);
        box.classList.toggle('bright', e > 0.62);
        g.fillStyle = p.g.top; // 海的顶上会化进底色，这里的底就是这片天
        g.fillRect(0, 0, w, h);
        if (live) pen.onto(g, 'sea', 0, 0, w, h, board.scale, { T: time, H: [line, x, 0.5 + 0.5 * e, 0], M: [0, 0, 0, 0], A: [0, 0, 0, w], QZ: [-99, w, line + 30, h], ...seaColors(p) });
        else stillSea(g, w, h, { line, star: x, ready: 0.5 + 0.5 * e }, { ...p, dark: p.dark > 0.5 ? 1 : 0 });
        if (!view.stops.length) return;
        // 太阳走的路：每档一个点，垂一条细线到字上；走过的是实线
        const ink = bright > 0.5 ? '#1f5468' : '#ffffff';
        g.strokeStyle = g.fillStyle = ink;
        g.lineWidth = board.hair;
        view.stops.forEach((_, i) => {
          const [a, b] = at(share(i));
          const thin = board.snap(a) + board.hair / 2;
          g.globalAlpha = 0.15;
          g.beginPath(); g.moveTo(thin, b + 5); g.lineTo(thin, h - 46); g.stroke();
          g.globalAlpha = share(i) <= e + 0.01 ? 0.95 : 0.55;
          g.beginPath(); g.arc(a, b, 2.5, 0, TAU); g.fill();
        });
        if (view.stops.length > 1) {
          g.lineWidth = 1;
          g.globalAlpha = 0.3; g.setLineDash([2, 5]); g.beginPath(); g.moveTo(x, y); g.lineTo(...at(1)); g.stroke(); g.setLineDash([]);
          g.globalAlpha = 0.75; g.lineWidth = 1.5; g.beginPath(); g.moveTo(...at(0)); g.lineTo(x, y); g.stroke();
        }
        g.globalAlpha = 1;
        const r = 11 + 5 * e;
        g.save();
        g.beginPath(); g.rect(0, 0, w, line); g.clip();
        const glow = g.createRadialGradient(x, y, 0, x, y, r * 5.2);
        const warm = bright > 0.5 ? '#ffc24d' : '#ffb163';
        for (const [stop, a] of [[0, 0.62], [0.35, 0.26], [1, 0]]) glow.addColorStop(stop, alpha(warm, a));
        g.fillStyle = glow;
        g.fillRect(x - r * 6, y - r * 6, r * 12, r * 12);
        g.fillStyle = '#fffaf0';
        g.shadowColor = bright > 0.5 ? '#ffb629' : '#ffcf8a';
        g.shadowBlur = 18 * board.scale;
        g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill();
        g.restore();
        g.strokeStyle = bright > 0.5 ? '#ffffff' : '#fff3dc';
        g.globalAlpha = 0.9;
        g.lineWidth = 1.5;
        g.beginPath(); g.arc(x, y, r + 5, 0, TAU); g.stroke();
        g.globalAlpha = 1;
      },
    });
    const door = createDoor(ctx, box, scene, () => scene.show());
    ctx.on(stops, 'click', (event) => { const id = event.target.closest('[data-pick]')?.dataset.pick; if (id) ctx.do.pick(id); });
    ctx.on(stops, 'pointerover', (event) => { const id = event.target.closest('[data-pick]')?.dataset.pick; if (id && id !== view.aim) ctx.do.aim(id); });

    const lay = () => {
      layPanel(ctx, box, WIDE);
      const width = Math.min(WIDE, ctx.place.pane.width - 20);
      const step = view.stops.length > 1 ? width * (1 - PAD * 2) / (view.stops.length - 1) : width * 0.6;
      stops.style.setProperty('--wide', `${Math.min(step, width * PAD * 2 + 24)}px`);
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
          morph(stops, next.stops.map((stop, i) => ctx.el('button', { type: 'button', role: 'radio', 'data-pick': stop.value, 'aria-checked': String(i === next.at), 'data-aim': stop.value === next.aim }, ctx.el('span', { text: stop.label + (next.busy === stop.value ? ' …' : '') }))));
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
      unmount() { scene.hide(); },
    };
  },
};

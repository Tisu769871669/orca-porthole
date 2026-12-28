// 子午的选模型：一张星图，加一份星表。点越实额度剩得越多；黄铜照准臂指着键盘停着的、或鼠标指着的那颗。
import { createDoor, createView, layPanel, PANEL_CSS } from '../../_kit/panel.js';
import { watchScale } from '../../_kit/board.js';
import { useFonts } from '../../_kit/fonts.js';
import { TAU, alpha } from '../../_kit/math.js';
import { morph } from '../../_kit/morph.js';
import { shortName } from '../../_kit/names.js';
import { FONTS } from '../lib/fonts.js';
import { palette } from '../lib/palette.js';
import { PLATE, dialValues, stillPlate } from '../lib/plate.js';

const WIDE = 572;
const CHART = 236;
const SHADE = 16; // 表盘外面留给影子的一圈

/** 每家占一段弧，按模型多少分；弧上的点一远一近地排开，连起来就是星座。 */
export function starChart(groups) {
  const gap = groups.length > 1 ? 0.34 : 0.6;
  const total = groups.reduce((sum, group) => sum + Math.max(1.4, group.models.length), 0);
  const free = TAU - gap * groups.length;
  let at = -Math.PI * 0.94;
  const arcs = [];
  const stars = new Map();
  for (const group of groups) {
    const span = free * Math.max(1.4, group.models.length) / total;
    const n = group.models.length;
    arcs.push({ name: group.vendor, from: at, to: at + span, ids: group.models.map((model) => model.id) });
    group.models.forEach((model, i) => {
      const u = n === 1 ? 0.5 : 0.1 + 0.8 * i / (n - 1);
      stars.set(model.id, { angle: at + span * u, reach: [0.52, 0.74, 0.62, 0.42][i % 4] });
    });
    at += span + gap;
  }
  return { arcs, stars };
}

export default {
  slot: 'pane',
  css: `${PANEL_CSS}
    .pop.open { display: flex; } .pop { display: flex; gap: 22px; padding: 18px 22px 16px 18px; }
    .chart { position: relative; width: ${CHART}px; height: ${CHART}px; flex: none; align-self: center; cursor: pointer; }
    .book { flex: 1; min-width: 0; display: flex; flex-direction: column; }
    input { all: unset; display: block; width: 100%; height: 32px; line-height: 32px; box-sizing: border-box; border-bottom: 1px solid var(--rule); font-size: 13.5px; color: var(--ink); padding: 0 2px; caret-color: var(--caret); }
    input::placeholder { color: var(--ink-2); }
    input:focus { border-color: var(--accent); }
    .list { flex: 1; min-height: 0; max-height: 336px; overflow: hidden auto; scrollbar-width: none; margin: 4px 0 0 -14px; padding-left: 14px; }
    .list::-webkit-scrollbar { display: none; }
    .list.more { mask: linear-gradient(#000 calc(100% - 40px), transparent); } /* 下面还有 */
    .list u { text-decoration: none; font-weight: 400; font-size: 12px; color: var(--ink-2); margin-left: 6px; }
    h4 { margin: 0; font: 300 13.5px/1.6 var(--font-number); letter-spacing: 0.04em; color: var(--ink-2); border-top: 1px solid var(--rule); padding: 5px 0 1px; }
    h4, .head { display: flex; justify-content: space-between; align-items: baseline; } .head + h4 { border: 0; }
    .head { gap: 10px; font: 400 12px/1.6 var(--font-label); color: var(--ink-2); padding: 4px 0 2px; border-bottom: 1px solid var(--rule); } .head b { min-width: 104px; font-weight: 400; } .head small { flex: 1; font-size: inherit; } .list .head i { font: inherit; color: inherit; }
    .list i.dim { color: var(--faint); }
    .list button { display: flex; align-items: baseline; gap: 10px; width: 100%; padding: 3.5px 0; position: relative; line-height: 1.5; transition: opacity var(--time-quick); }
    .list button b { font-weight: 400; color: var(--ink); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; flex: 0 1 auto; min-width: 104px; }
    .list button:not(:has(small:not(:empty))) b { flex: 1; } .list small:empty { display: none; } .list small { min-width: 48px; }
    .list button small { flex: 1; min-width: 0; font-size: 12.5px; color: var(--ink-2); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .list i { font: 300 15px/1 var(--font-number); font-style: normal; color: var(--ink); font-variant-numeric: lining-nums tabular-nums; } .list em { font-style: normal; font-size: 0.72em; color: var(--ink-2); }
    .list .low i, .list .low em { color: var(--hot); }
    .list button:hover b, .list [data-aim] b { color: var(--strong); }
    .list [data-aim]::before { content: ''; position: absolute; left: -13px; top: 50%; border: 4px solid transparent; border-left: 6px solid var(--accent); transform: translateY(-50%); }
    .list [aria-selected=true] b { color: var(--accent); font-weight: 600; }
    .list button:disabled { opacity: 0.3; }
    .busy b::after { content: ' …'; }
    .none { color: var(--ink-2); margin: 10px 0; }
    @media (max-width: 620px) { .chart { display: none; } }
  `,
  mount(ctx, first) {
    let view = first;
    let hover = null;
    let plan = starChart(first.groups);
    let turn = null; // 臂转到哪了，角度可以一直加，不倒着转大半圈
    const chart = ctx.el('div.chart', { 'aria-hidden': 'true' });
    const input = ctx.el('input', { type: 'text', 'data-focus': true, spellcheck: 'false', autocomplete: 'off' });
    const list = ctx.el('div.list', { role: 'listbox' });
    const wrong = ctx.el('p.wrong');
    const box = ctx.el('section.pop', { role: 'dialog' }, chart, ctx.el('div.book', {}, input, list, wrong));
    ctx.root.append(box);

    const all = () => view.groups.flatMap((group) => group.models);
    const shown = () => all().find((model) => model.id === (hover ?? view.aim)) ?? all().find((model) => model.on) ?? null;
    const aims = () => {
      const star = plan.stars.get(shown()?.id);
      if (!star) return { arm: turn ?? -1.6, len: 0.2 };
      let to = star.angle;
      if (turn !== null) { while (to - turn > Math.PI) to -= TAU; while (to - turn < -Math.PI) to += TAU; }
      turn = to;
      return { arm: to, len: star.reach };
    };
    const scene = createView(ctx, chart, {
      programs: { plate: PLATE }, aims, margin: SHADE, tau: { arm: 0.2, len: 0.2 },
      paint(g, w, h, { pen, live, now, board }) {
        const p = palette(ctx.sky);
        const c = p.g;
        const R = Math.min(w, h) / 2 - 3 - SHADE;
        const r = R - 9;
        const [cx, cy] = [w / 2, h / 2];
        if (live) pen.onto(g, 'plate', 0, 0, w, h, board.scale, dialValues(p, cx, cy, R, now.arm));
        else stillPlate(g, { dial: { x: cx, y: cy, R } }, p, { box: false, angle: now.arm });
        g.save();
        g.translate(cx, cy);
        const dot = (x, y, s) => { g.beginPath(); g.arc(x, y, s, 0, TAU); g.fill(); };
        const ray = (a, from, to) => { g.beginPath(); g.moveTo(Math.cos(a) * from, Math.sin(a) * from); g.lineTo(Math.cos(a) * to, Math.sin(a) * to); g.stroke(); };
        g.lineWidth = 1;
        g.strokeStyle = c.tick;
        g.globalAlpha = 0.2;
        for (const k of [0.25, 0.5, 0.75]) { g.beginPath(); g.arc(0, 0, r * k, 0, TAU); g.stroke(); }
        for (let i = 0; i < 120; i += 1) { const big = i % 10 === 0; g.globalAlpha = big ? 0.8 : 0.38; ray(i / 120 * TAU, r - (big ? 8 : 4.5), r - 1); }
        g.globalAlpha = 0.11;
        for (let i = 0; i < 12; i += 1) ray(i / 12 * TAU, r * 0.12, r - 10);
        // 每家的名字沿着边走
        g.fillStyle = p.text2;
        g.font = '300 13px "Suite Spectral", Georgia, serif';
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        for (const arc of plan.arcs) {
          const middle = (arc.from + arc.to) / 2;
          const down = Math.sin(middle) > 0;
          const rr = r - 17;
          const wide = [...arc.name].map((letter) => g.measureText(letter).width + 2.2);
          const all_ = wide.reduce((sum, x) => sum + x, 0);
          const fits = all_ / rr < arc.to - arc.from + 0.3; // 家数太多、弧太短，就不沿着边写了，右边的表里有
          if (!fits) { g.globalAlpha = 0.45; g.beginPath(); g.arc(0, 0, rr, arc.from, arc.to); g.stroke(); continue; }
          let t = middle + (down ? 1 : -1) * all_ / 2 / rr;
          g.globalAlpha = 1;
          [...arc.name].forEach((letter, i) => {
            const half = wide[i] / 2 / rr * (down ? -1 : 1);
            t += half;
            g.save(); g.rotate(t); g.translate(rr, 0); g.rotate(down ? -Math.PI / 2 : Math.PI / 2); g.fillText(letter, 0, 0); g.restore();
            t += half;
          });
          g.globalAlpha = 0.45;
          const half = all_ / 2 / rr + 0.05;
          for (const [a, b] of [[arc.from, middle - half], [middle + half, arc.to]]) if (b > a) { g.beginPath(); g.arc(0, 0, rr, a, b); g.stroke(); }
        }
        const at = (id) => { const star = plan.stars.get(id); return [Math.cos(star.angle) * star.reach * r * 0.93, Math.sin(star.angle) * star.reach * r * 0.93]; };
        g.globalAlpha = 0.42;
        for (const arc of plan.arcs) { g.beginPath(); arc.ids.forEach((id, i) => { const [x, y] = at(id); if (i) g.lineTo(x, y); else g.moveTo(x, y); }); g.stroke(); }
        // 照准臂
        g.save();
        g.rotate(now.arm);
        g.globalAlpha = 1;
        g.strokeStyle = c.edge;
        g.lineWidth = 1.4;
        const reach = now.len * r * 0.93;
        g.beginPath(); g.moveTo(-r * 0.16, 0); g.lineTo(reach - 13, 0); g.stroke();
        g.beginPath(); g.arc(reach, 0, 13, 0, TAU); g.stroke();
        g.fillStyle = c.edge; dot(0, 0, 4.5);
        g.fillStyle = p.bg; dot(0, 0, 1.6);
        g.restore();
        for (const model of all()) {
          const [x, y] = at(model.id);
          const solid = model.left === null ? 0.72 : 0.34 + 0.66 * model.left / 100;
          const seen = model.match ? 1 : 0.18;
          if (model.on) { const halo = g.createRadialGradient(x, y, 0, x, y, 18); for (const [stop, a] of [[0, 1], [0.35, 0.42], [1, 0]]) halo.addColorStop(stop, alpha(c.lit, a * (p.dark ? 0.7 : 0.4) * seen)); g.globalAlpha = 1; g.fillStyle = halo; g.fillRect(x - 18, y - 18, 36, 36); }
          g.globalAlpha = seen * (model.on ? 1 : solid);
          g.fillStyle = model.on ? c.lit : model.low ? p.warn : p.text;
          dot(x, y, model.on ? 4.4 : 3.2);
          if (model.low) { g.globalAlpha = seen; g.strokeStyle = p.warn; g.lineWidth = 1; g.beginPath(); g.arc(x, y, 6.2, 0, TAU); g.stroke(); }
        }
        // 臂指着的那颗，名字写在旁边，挑一个不压着别的点的方向
        const model = shown();
        if (model) {
          const [x, y] = at(model.id);
          g.globalAlpha = 1;
          g.font = `600 12.5px ${getFamily()}`;
          const label = shortName(model.name, plan.arcs.find((arc) => arc.ids.includes(model.id))?.name).name.replace(/^(.{20}).{2,}$/, '$1…');
          const half = g.measureText(label).width / 2;
          const room = ([a, b]) => Math.min(13, ...all().filter((item) => item !== model).map((item) => { const [X, Y] = at(item.id); return Math.hypot(Math.max(0, Math.abs(X - a) - half), Math.max(0, Math.abs(Y - b) - 7)); }), r * 0.84 - Math.hypot(Math.abs(a) + half, b));
          const [tx, ty] = [[x, y + 25], [x, y - 24], ...(x < 0 ? [[x - 19 - half, y], [x + 19 + half, y]] : [[x + 19 + half, y], [x - 19 - half, y]])].reduce((a, b) => (room(b) > room(a) + 1 ? b : a));
          g.lineWidth = 4;
          g.lineJoin = 'round';
          g.strokeStyle = p.dark ? c.plate2 : p.bg;
          g.strokeText(label, tx, ty + 1);
          g.fillStyle = p.strong;
          g.fillText(label, tx, ty + 1);
        }
        g.restore();
      },
    });
    const getFamily = () => ctx.root.host.ownerDocument.defaultView.getComputedStyle(box).fontFamily;
    const free = useFonts(ctx, FONTS, () => scene.draw());
    const door = createDoor(ctx, box, scene, () => { turn = null; list.scrollTop = 0; scene.show({ len: 0.2 }); show(); });
    const show = () => list.querySelector('[data-aim], [aria-selected=true]')?.scrollIntoView({ block: 'nearest' });
    const point = (id) => { if (id === hover) return; hover = id; scene.poke(); scene.draw(); };

    ctx.on(input, 'input', () => ctx.do.search(input.value));
    ctx.on(list, 'click', (event) => { const id = event.target.closest('[data-pick]')?.dataset.pick; if (id) ctx.do.pick(id); });
    ctx.on(list, 'pointerover', (event) => point(event.target.closest('[data-pick]')?.dataset.pick ?? null));
    ctx.on(list, 'pointerleave', () => point(null));
    // 星图上也能点：离鼠标最近的那颗
    const nearest = (event) => {
      const base = chart.getBoundingClientRect();
      const [x, y] = [event.clientX - base.left - CHART / 2, event.clientY - base.top - CHART / 2];
      const r = (CHART / 2 - 12) * 0.93;
      const [id, far] = all().filter((model) => model.match).map((model) => { const star = plan.stars.get(model.id); return [model.id, Math.hypot(Math.cos(star.angle) * star.reach * r - x, Math.sin(star.angle) * star.reach * r - y)]; }).reduce((a, b) => (b[1] < a[1] ? b : a), [null, 26]);
      return far < 26 ? id : null;
    };
    ctx.on(chart, 'pointermove', (event) => point(nearest(event)));
    ctx.on(chart, 'pointerleave', () => point(null));
    ctx.on(chart, 'click', (event) => { const id = nearest(event); if (id) ctx.do.pick(id); });

    const entry = (full, vendor) => { const { name, note } = shortName(full, vendor); return ctx.el('b', { text: name }, note && ctx.el('u', { text: note })); };
    const more = () => list.classList.toggle('more', list.scrollTop + list.clientHeight < list.scrollHeight - 6);
    ctx.on(list, 'scroll', more);
    const lay = () => layPanel(ctx, box, WIDE, 12);
    watchScale(ctx, () => scene.draw());
    return {
      update(next) {
        view = next;
        if (next.open) {
          const { words } = next;
          plan = starChart(next.groups);
          box.setAttribute('aria-label', words.title);
          input.placeholder = words.search;
          input.setAttribute('aria-label', words.search);
          if (input.value !== next.query) input.value = next.query;
          const top = list.scrollTop;
          const known = next.groups.some((group) => group.models.some((model) => model.left !== null));
          // 一家共用一份额度时，只在这家的名字后面写一次；有的读不到就画一道淡杠，别让人以为是用完了
          const shared = (group) => (group.models.length > 1 && group.models.every((model) => model.left !== null && model.left === group.models[0].left) ? group.models[0] : null);
          const rest = (model) => (model.left === null ? known && ctx.el('i.dim', { text: '—' }) : ctx.el('i', { text: model.left }, ctx.el('em', { text: '%' })));
          morph(list, [ctx.el('div.head', {}, ctx.el('b', { text: ctx.t('名', 'Name') }), ctx.el('small', { text: ctx.t('擅长', 'Good at') }), known && ctx.el('i', { text: words.left })),
            ...next.groups.flatMap((group) => [ctx.el(`h4${shared(group)?.low ? '.low' : ''}`, { 'data-key': group.vendor }, ctx.el('span', { text: group.vendor }), shared(group) && rest(shared(group))), ...group.models.map((model) => ctx.el(`button${model.low ? '.low' : ''}${next.busy === model.id ? '.busy' : ''}`, {
            type: 'button', role: 'option', 'data-pick': model.id, 'aria-selected': String(model.on), 'data-aim': model.id === next.aim, disabled: !model.match, title: [model.name, model.hint].filter(Boolean).join('\n'),
          }, entry(model.name, group.vendor), ctx.el('small', { text: model.hint ?? '' }), !shared(group) && rest(model)))]),
          ...(next.aim === null ? [ctx.el('p.none', { text: words.none })] : [])]);
          list.scrollTop = top;
          wrong.textContent = next.error ?? '';
          lay();
          more();
          scene.poke();
          scene.draw();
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

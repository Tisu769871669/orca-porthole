// 启明的选模型：夜空里的星座，一家一座，一个模型一颗星。越亮额度剩得越多；小船停在正在用的那颗下面。
import { createDoor, createView, layPanel, PANEL_CSS } from '../../_kit/panel.js';
import { watchScale } from '../../_kit/board.js';
import { clamp } from '../../_kit/math.js';
import { nameWidth, shortName, usualWidth } from '../../_kit/names.js';
import { palette } from '../lib/palette.js';
import { SEA, seaColors, stillSea } from '../lib/sea.js';
import { STAR_PATH } from '../lib/star.js';

const WIDE = 600;
const TALL = 400;
const HORIZON = 0.76;
const ROW = 52;

/** 编号变成一个稳定的 0–1，星的位置错落开，但每次打开都一样。 */
const speck = (text, salt) => { let h = salt * 7919 + 2166136261; for (const c of text) h = Math.imul(h ^ c.charCodeAt(0), 16777619); h ^= h >>> 13; return ((h >>> 0) % 997) / 997; };

// 一家不超过四个时，使用预设星位：高低错落，会分叉。x、y 是像素，links 是谁连谁
const SHAPES = [
  { at: [[44, 74]], links: [] },
  { at: [[40, 46], [74, 142]], links: [[0, 1]] },
  { at: [[44, 28], [92, 100], [30, 160]], links: [[0, 1], [1, 2]] },
  { at: [[78, 62], [116, 132], [34, 174], [26, 16]], links: [[3, 0], [0, 1], [0, 2]] },
];
const DROP = [0, 20, 8]; // 几家不在一条线上

/** 三家以内、一家不超过四个：手摆的星座。一家占多宽看它的名字，摆不下就把左右摆幅收小，还不行返回 null。 */
function handmade(groups, width) {
  if (groups.length > 3 || groups.some((group) => group.models.length > SHAPES.length)) return null;
  const shapes = groups.map((group) => SHAPES[group.models.length - 1]);
  const wide = (group, i, k) => Math.max(...group.models.map((model, n) => shapes[i].at[n][0] * k + 34 + nameWidth(model.name, group.vendor)));
  const k = [1, 0.85, 0.7, 0.55].find((k_) => groups.reduce((sum, group, i) => sum + wide(group, i, k_) + 12, 0) <= width - 28);
  if (!k) return null;
  const all = groups.reduce((sum, group, i) => sum + wide(group, i, k), 0);
  const gap = Math.min(46, (width - 28 - all) / groups.length);
  let left = (width - all - gap * (groups.length - 1)) / 2 - 4;
  const [stars, names, lines] = [[], [], []];
  groups.forEach((group, i) => {
    const { at, links } = shapes[i];
    const put = at.map(([x, y]) => [left + x * k, 42 + DROP[i] + y]);
    const top = Math.min(...put.map(([, y]) => y));
    names.push({ text: group.vendor, x: put.find(([, y]) => y === top)[0] - 8, y: top - 40 });
    group.models.forEach((model, n) => stars.push({ id: model.id, vendor: group.vendor, x: put[n][0], y: put[n][1], first: n === 0, room: Math.round(left + wide(group, i, k) + gap - put[n][0] - 30) }));
    for (const [a, b] of links) lines.push(stroke(put[a], put[b], [group.models[a].id, group.models[b].id]));
    left += wide(group, i, k) + gap;
  });
  return { stars, names, lines, down: 0, height: 250 };
}

function stroke([ax, ay], [bx, by], ends) {
  const gap = 15 / Math.hypot(bx - ax, by - ay);
  return { d: `M${(ax + (bx - ax) * gap).toFixed(1)} ${(ay + (by - ay) * gap).toFixed(1)}L${(bx - (bx - ax) * gap).toFixed(1)} ${(by - (by - ay) * gap).toFixed(1)}`, ends };
}

/** 一家占一块天，星一上一下地排下去，连起来就是星座。有几家、几个模型都排得开，装不下的往下滚。 */
export function chart(groups, width) {
  const made = handmade(groups, width);
  if (made) return made;
  // 一栏多宽看名字有多长：星在左、名字在右，再长就用省略号
  const label = usualWidth(groups, 84, 190);
  const need = 78 + label; // 边距 30、错落 8、星到字 34、字后面留 6
  const columns = Math.max(1, Math.min(groups.length, Math.floor((width - 10) / need)));
  const most = Math.max(1, ...groups.map((group) => Math.ceil(group.models.length / 3)));
  const cell = Math.min(width / columns, Math.max(200, Math.min(most, Math.floor((width - 10) / need)) * need + 10)); // 只有一两家时不摊开，聚在中间
  const margin = (width - cell * columns) / 2;
  const stars = [];
  const names = [];
  const lines = [];
  let top = 0;
  for (let row = 0; row < groups.length; row += columns) {
    let tall = 0;
    groups.slice(row, row + columns).forEach((group, column) => {
      const left = margin + column * cell;
      const lanes = Math.max(1, Math.min(Math.ceil(group.models.length / 3), Math.floor((cell - 10) / need)));
      const count = Math.ceil(group.models.length / lanes);
      names.push({ text: group.vendor, x: left + 32, y: top + 8 });
      const path = group.models.map((model, i) => {
        const line = i % count; // 多列时一列一列往下排，连线只在一列里走，不从名字上穿过去
        const lane = Math.floor(i / count);
        const sway = line % 2 ? Math.min(40, Math.max(0, cell / lanes - need)) : 0; // 一栏里一左一右地错开，名字长就少错一点
        const x = left + 30 + lane * (cell / lanes) + sway + speck(model.id, 1) * 8;
        const y = top + 52 + line * ROW + (lanes > 1 && lane % 2 ? 14 : 0) + (speck(model.id, 2) - 0.5) * 10;
        stars.push({ id: model.id, vendor: group.vendor, x, y, room: Math.round(left + (lane + 1) * (cell / lanes) - x - 38) });
        return [x, y];
      });
      for (let i = 1; i < path.length; i += 1) {
        if (i % count === 0) continue;
        lines.push(stroke(path[i - 1], path[i], [group.models[i - 1].id, group.models[i].id]));
      }
      tall = Math.max(tall, 52 + count * ROW);
    });
    top += tall + 12;
  }
  const down = Math.max(0, (250 - top) * 0.32); // 没排满就往下放一点，别都挤在顶上
  for (const item of [...stars, ...names]) item.y += down;
  return { stars, names, lines, down, height: top + down };
}

export default {
  slot: 'pane',
  css: `${PANEL_CSS}
    .pop { overflow: hidden; height: ${TALL}px; }
    .sea { position: absolute; inset: 0; border-radius: inherit; overflow: hidden; }
    input { all: unset; position: absolute; z-index: 3; left: 16px; top: 12px; width: 190px; height: 32px; line-height: 32px; padding: 0 12px; box-sizing: border-box; border-radius: var(--round-2); font-size: 13.5px; color: var(--ink); background: var(--field); caret-color: var(--caret); }
    input::placeholder { color: var(--ink-2); }
    input:focus { box-shadow: inset 0 0 0 1px var(--edge); }
    .field { position: absolute; z-index: 1; left: 0; right: 0; top: 50px; bottom: ${Math.round(TALL * (1 - HORIZON)) - 6}px; overflow: hidden auto; scrollbar-width: none; mask: linear-gradient(transparent, #000 8px calc(100% - 18px), transparent); }
    .field::-webkit-scrollbar { display: none; }
    .map { position: relative; }
    /* 下面还有：海面上方一枚小箭头 */
    .below { position: absolute; z-index: 2; left: 50%; bottom: ${Math.round(TALL * (1 - HORIZON)) + 2}px; width: 8px; height: 8px; margin-left: -4px; border: solid var(--ink-2); border-width: 0 1.5px 1.5px 0; transform: rotate(45deg); opacity: 0; transition: opacity var(--time-quick); pointer-events: none; } .below.on { opacity: 0.8; }
    .map > svg { position: absolute; left: 0; top: 0; overflow: visible; pointer-events: none; }
    .map > svg path { stroke: var(--star-line); stroke-width: 1; fill: none; transition: opacity var(--time-quick); }
    .map > svg path.off { opacity: 0.25; }
    .name { position: absolute; color: var(--ink-2); font-size: 12px; letter-spacing: 0.1em; white-space: nowrap; }
    .one { position: absolute; width: 40px; height: 40px; margin: -20px 0 0 -20px; border-radius: 50%; transition: opacity var(--time-quick); }
    .one svg { position: absolute; left: 50%; top: 50%; width: 56px; height: 56px; margin: -28px 0 0 -28px; overflow: visible; transform: scale(var(--big, 0.36)); transition: transform var(--time-quick) var(--ease); }
    .one svg path { fill: var(--star-cold); }
    .one::before { content: ''; position: absolute; inset: 2px; border-radius: 50%; background: radial-gradient(circle, var(--star-halo), transparent 68%); opacity: var(--bright); }
    .one svg { opacity: var(--bright); }
    .one span { position: absolute; left: 34px; top: 50%; transform: translateY(-50%); white-space: nowrap; font-size: 13px; line-height: 1.35; color: var(--ink-2); max-width: var(--room); }
    .one span b { display: block; font-weight: inherit; overflow: hidden; text-overflow: ellipsis; }
    .one.first { --big: 0.42; } .one.first:hover, .one.first[data-aim] { --big: 0.48; }
    .one em, .one i { display: block; font-style: normal; font-weight: 400; font-size: 12px; color: var(--hot); } .one i { color: var(--ink-2); }
    .one:hover, .one[data-aim] { --big: 0.42; }
    .one:hover span, .one[data-aim] span { color: var(--ink); }
    .one[data-aim]::after { content: ''; position: absolute; inset: 3px; border-radius: 50%; border: 1px solid var(--accent); opacity: 0.7; }
    .one[aria-selected=true] { --big: 0.62; --bright: 1; --star-cold: var(--star); --star-halo: color-mix(in srgb, var(--star) 62%, transparent); }
    .one[aria-selected=true]::before { inset: -14px; }
    .one[aria-selected=true] span { color: var(--strong); font-weight: 600; }
    .one[aria-selected=true]::after { display: none; }
    .one:disabled { opacity: 0.22; }
    .one.busy svg { animation: wink 0.9s ease-in-out infinite alternate; }
    @keyframes wink { to { opacity: 0.35; } }
    .tell { position: absolute; z-index: 2; left: 20px; right: 20px; bottom: 15px; display: flex; gap: 14px; align-items: baseline; color: var(--desk); white-space: nowrap; }
    .tell b { font-size: 15px; font-weight: 600; color: var(--strong); overflow: hidden; text-overflow: ellipsis; } .tell span { flex: none; }
    .tell .hint { flex: 0 1 auto; margin-left: auto; overflow: hidden; text-overflow: ellipsis; }
    .tell .low { color: var(--hot); }
    .tell .wrong { color: var(--fail); font-size: 13px; }
  `,
  mount(ctx, first) {
    let view = first;
    let boat = 0.5; // 小船在横着的哪，0–1
    let hover = null;
    const sea = ctx.el('div.sea');
    const input = ctx.el('input', { type: 'text', 'data-focus': true, spellcheck: 'false', autocomplete: 'off' });
    const map = ctx.el('div.map', { role: 'listbox' });
    const field = ctx.el('div.field', {}, map);
    const tell = ctx.el('div.tell', { 'aria-live': 'polite' });
    const below = ctx.el('i.below');
    const box = ctx.el('section.pop', { role: 'dialog' }, sea, input, field, below, tell);
    const more = () => below.classList.toggle('on', field.scrollTop + field.clientHeight < field.scrollHeight - 12);
    ctx.on(field, 'scroll', more);
    ctx.root.append(box);

    const scene = createView(ctx, sea, {
      programs: { sea: SEA }, aims: () => ({ boat }), tau: { boat: 0.42 }, rest: () => (ctx.motion === 'lively' ? 12 : 0),
      paint(g, w, h, { pen, live, now, time, board }) {
        const p = palette(ctx.sky);
        const line = board.snap(h * HORIZON);
        const x = now.boat * w;
        g.fillStyle = p.g.top;
        g.fillRect(0, 0, w, h);
        if (live) pen.onto(g, 'sea', 0, 0, w, h, board.scale, { T: time, H: [line, x, 0.62, 0], M: [0, 0, 0, 0], A: [0, 0, 0, w], QZ: [-99, w, line + 34, h], ...seaColors(p) });
        else stillSea(g, w, h, { line, star: x, ready: 0.62 }, p);
        drawBoat(g, x, line + 9 + Math.sin(time * 1.3) * 0.8, clamp((boat - now.boat) * w * 0.004, -0.12, 0.12) + Math.sin(time * 0.9) * 0.02, p);
      },
    });
    const door = createDoor(ctx, box, scene, () => { field.scrollTop = 0; aimBoat(); scene.show(); show(); });

    ctx.on(input, 'input', () => ctx.do.search(input.value));
    ctx.on(map, 'click', (event) => { const id = event.target.closest('[data-pick]')?.dataset.pick; if (id) ctx.do.pick(id); });
    ctx.on(map, 'pointerover', (event) => { hover = event.target.closest('[data-pick]')?.dataset.pick ?? null; say(); });
    ctx.on(map, 'pointerleave', () => { hover = null; say(); });

    const left = (model) => ctx.t(`${view.words.left} ${model.left}%`, `${model.left}% ${view.words.left}`);
    const all = () => view.groups.flatMap((group) => group.models.map((model) => ({ ...model, vendor: group.vendor })));
    let drawn = '';
    function aimBoat() {
      const on = map.querySelector('[aria-selected=true]');
      boat = on ? clamp(Number.parseFloat(on.style.left) / Math.max(1, map.clientWidth || WIDE), 0.05, 0.95) : 0.5;
    }
    /** 名单或宽度变了才重排，搜字、移动只改样子。 */
    function fill() {
      const width = Math.min(WIDE, ctx.place.pane.width - 20);
      const key = JSON.stringify([width, view.groups.map((group) => [group.vendor, group.models.map((model) => model.id)])]);
      const models = new Map(all().map((model) => [model.id, model]));
      if (key !== drawn) {
        drawn = key;
        const plan = chart(view.groups, width);
        map.style.height = `${plan.height}px`;
        const svg = `<svg width="${width}" height="${plan.height}">${plan.lines.map((line) => `<path transform="translate(0 ${plan.down})" d="${line.d}" data-a="" data-b=""/>`).join('')}</svg>`;
        map.innerHTML = svg;
        map.querySelectorAll('path').forEach((path, i) => { [path.dataset.a, path.dataset.b] = plan.lines[i].ends; });
        map.append(
          ...plan.names.map((name) => { const node = ctx.el('span.name', { text: name.text }); Object.assign(node.style, { left: `${name.x}px`, top: `${name.y}px` }); return node; }),
          ...plan.stars.map((star) => {
            const node = ctx.el('button.one', { type: 'button', role: 'option', 'data-pick': star.id });
            Object.assign(node.style, { left: `${star.x}px`, top: `${star.y}px` });
            node.style.setProperty('--room', `${star.room}px`);
            node.dataset.vendor = star.vendor;
            node.classList.toggle('first', Boolean(star.first)); // Orca 名单里每家排头的那个大一点
            node.innerHTML = `<svg viewBox="-28 -28 56 56" aria-hidden="true"><path d="${STAR_PATH.solid}"/><circle r="4" fill="#fff"/></svg><span><b></b></span>`;
            return node;
          }),
        );
      }
      for (const node of map.querySelectorAll('.one')) {
        const model = models.get(node.dataset.pick);
        node.setAttribute('aria-selected', String(model.on));
        node.toggleAttribute('data-aim', model.id === view.aim);
        node.disabled = !model.match;
        node.classList.toggle('busy', view.busy === model.id);
        node.style.setProperty('--bright', model.left === null ? 0.72 : (0.3 + 0.7 * (model.left / 100) ** 0.8).toFixed(2));
        const label = node.lastChild;
        const { name, note } = shortName(model.name, node.dataset.vendor);
        label.firstChild.textContent = name;
        node.title = model.name;
        for (const old of label.querySelectorAll('em, i')) old.remove();
        if (note) label.append(ctx.el('i', { text: note }));
        if (model.low) label.append(ctx.el('em', { text: left(model) }));
        node.setAttribute('aria-label', [model.name, model.vendor, model.left !== null && left(model)].filter(Boolean).join(ctx.t('，', ', ')));
      }
      for (const path of map.querySelectorAll('path[data-a]')) path.classList.toggle('off', !models.get(path.dataset.a)?.match || !models.get(path.dataset.b)?.match);
      aimBoat();
      more();
    }
    function show() { map.querySelector('[data-aim], [aria-selected=true]')?.scrollIntoView({ block: 'nearest' }); }
    /** 下面那行字：指着谁说谁，没指着就说键盘停着的那个。 */
    function say() {
      const { words } = view;
      const model = all().find((item) => item.id === (hover ?? view.aim));
      tell.replaceChildren(...(view.error ? [ctx.el('span.wrong', { text: view.error })] : !model ? [ctx.el('span', { text: words.none })] : [
        ctx.el('b', { text: model.name }), ctx.el('span', { text: model.vendor }),
        model.left !== null && ctx.el(`span${model.low ? '.low' : ''}`, { text: left(model) }), model.hint && ctx.el('span.hint', { text: model.hint }),
      ].filter(Boolean)));
    }
    const lay = () => layPanel(ctx, box, WIDE);
    watchScale(ctx, () => scene.draw());
    return {
      update(next) {
        view = next;
        if (next.open) {
          box.setAttribute('aria-label', next.words.title);
          input.placeholder = next.words.search;
          input.setAttribute('aria-label', next.words.search);
          if (input.value !== next.query) input.value = next.query;
          lay();
          fill();
          say();
          scene.poke();
        }
        door.set(next.open);
      },
      place() { if (view.open) { lay(); fill(); } scene.draw(); },
      recolor() { scene.draw(); },
      sleep(value) { scene.sleep(value); },
      unmount() { scene.hide(); },
    };
  },
};

function drawBoat(g, x, y, tilt, p) {
  const hull = p.dark ? '#0a0f1a' : '#234b5c';
  g.save();
  g.translate(x, y);
  g.rotate(tilt);
  g.fillStyle = p.dark ? '#f2e6cd' : '#ffffff';
  g.beginPath(); g.moveTo(1, -25); g.quadraticCurveTo(13, -13, 11.5, -4); g.lineTo(1, -4); g.fill();
  g.globalAlpha = 0.72;
  g.beginPath(); g.moveTo(-1, -21); g.quadraticCurveTo(-9, -11, -8.5, -4); g.lineTo(-1, -4); g.fill();
  g.globalAlpha = 1;
  g.strokeStyle = hull;
  g.lineWidth = 1.2;
  g.beginPath(); g.moveTo(0, -27); g.lineTo(0, -2); g.stroke();
  g.fillStyle = hull;
  g.beginPath(); g.moveTo(-14, -3); g.lineTo(15, -3); g.quadraticCurveTo(11, 3.5, 5, 3.5); g.lineTo(-7, 3.5); g.quadraticCurveTo(-12, 3, -14, -3); g.fill();
  if (p.dark) { g.strokeStyle = p.g.rim; g.globalAlpha = 0.55; g.lineWidth = 0.8; g.stroke(); }
  g.restore();
}

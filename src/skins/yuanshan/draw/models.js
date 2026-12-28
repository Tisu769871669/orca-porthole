// 远山的选模型：一幅手卷。一家一座山，一个模型一间亮着灯的小屋；灯越亮额度剩得越多，正在用的是朱砂灯。家数多了，手卷就横着展开。
import { createDoor, createView, layPanel, PANEL_CSS } from '../../_kit/panel.js';
import { watchScale } from '../../_kit/board.js';
import { useFonts } from '../../_kit/fonts.js';
import { nameWidth, shortName, usualWidth } from '../../_kit/names.js';
import { FONTS } from '../lib/fonts.js';
import { COUNT, HILLS, MIST, crag, inkColors, peak, paper, stillHills } from '../lib/hills.js';
import { palette } from '../lib/palette.js';
import { RING } from '../lib/ring.js';

const WIDE = 600;
const TALL = 400;
const ROWS = [0.34, 0.5, 0.635, 0.76]; // 一座山从上到下四间屋子的高度
const SWAY = [0, 26, -22, 14];         // 左右错开，别排成一条直线

const NOTE = 58; // 右边留一条空地给竖着题的说明

/** 每家几间屋子、山多宽、山尖在哪。room 是不展开时看得见的宽度。 */
export function scroll(groups, room) {
  const label = usualWidth(groups, 76, 194) + 6;
  const lane = label + 50; // 一列屋子占多宽：屋子在左，名字在右
  const hills = groups.map((group) => { const lanes = Math.max(1, Math.ceil(group.models.length / ROWS.length)); return { vendor: group.vendor, models: group.models, lanes, need: lanes * lane + 6 }; });
  const need = hills.reduce((sum, hill) => sum + hill.need, 0);
  const spare = Math.max(0, room - need - 44);
  const each = Math.min(70, spare / Math.max(1, hills.length));
  let x = 24 + (spare - each * hills.length) / 2;
  for (const [i, hill] of hills.entries()) {
    hill.wide = hill.need + each;
    hill.at = x + 44 + each * 0.5;
    hill.tall = TALL * [0.62, 0.5, 0.42, 0.55][i % 4];
    hill.layer = 3 - (i % 3);
    x += hill.wide;
  }
  const long = x + 20 > room;
  const width = long ? x + 20 : room + NOTE; // 不长就铺满，说明写在右上角的天上
  const data = new Float32Array(COUNT * 4);
  for (let i = 0; i < COUNT; i += 1) {
    const u = i / (COUNT - 1) * width;
    const rough = (a, seed) => crag(u * a, seed) - 0.55;
    data[i] = TALL * 0.6 - peak(u, width * 0.36, width * 0.3, width * 0.26, TALL * 0.13) - peak(u, width * 0.9, width * 0.3, width * 0.2, TALL * 0.1) - rough(0.013, 5) * 22;
    for (const layer of [1, 2, 3]) {
      const floor = TALL * [0, 0.8, 0.86, 0.93][layer];
      const bulk = hills.filter((hill) => hill.layer === layer).reduce((most, { at, lanes, wide, tall }) => {
        const [l, r] = [Math.min(92, lane * 0.62), Math.max(lane * 0.66, wide * 0.62)];
        let top = Math.max(peak(u, at, l, r, tall, 1.5), peak(u, at - l * 0.42, l * 0.7, r * 0.3, tall * 0.6, 1.3), peak(u, at + r * 0.36, r * 0.3, r * 0.6, tall * 0.64, 1.35));
        for (let n = 1; n < lanes; n += 1) top = Math.max(top, peak(u, at + n * lane, lane * 0.7, lane * 0.74, tall * (0.92 - n * 0.06), 1.4));
        return Math.max(most, top);
      }, 0);
      data[layer * COUNT + i] = floor - bulk - rough(0.024, 17 + layer * 27) * TALL * 0.16 - (crag(u * 0.09, 26 + layer * 9) - 0.55) * TALL * 0.03;
    }
  }
  const huts = new Map();
  for (const hill of hills) hill.models.forEach((model, i) => {
    const n = Math.floor(i / ROWS.length);
    const row = i % ROWS.length;
    const at = hill.at + n * lane + SWAY[row];
    const ground = data[hill.layer * COUNT + Math.round(at / width * (COUNT - 1))];
    huts.set(model.id, { x: at, y: Math.min(TALL * 0.84, Math.max(ROWS[row] * TALL - (row ? 0 : hill.tall < TALL * 0.55 ? -26 : 0), ground + 7)) });
  });
  // 屋子落在山上以后可能挤到一起，往下错开
  for (const hill of hills) for (let n = 0; n < hill.lanes; n += 1) {
    let last = -99;
    for (const model of hill.models.slice(n * ROWS.length, (n + 1) * ROWS.length)) { const hut = huts.get(model.id); hut.y = Math.min(TALL - 40, Math.max(hut.y, last + 42)); last = hut.y; }
  }
  for (const hill of hills) for (const model of hill.models) { const hut = huts.get(model.id); hut.vendor = hill.vendor; hut.room = Math.max(label, Math.min(nameWidth(model.name, hill.vendor) + 4, (hill === hills.at(-1) ? width - (long ? 0 : NOTE) : 0) - hut.x - 44)); }
  return { hills, huts, width, data, long };
}

export default {
  slot: 'pane',
  css: `${PANEL_CSS}
    .pop { height: ${TALL}px; overflow: hidden; }
    .roll { position: absolute; inset: 0; overflow: auto hidden; scrollbar-width: none; } .roll::-webkit-scrollbar { display: none; }
    .long .roll { right: ${NOTE}px; }
    .art { position: relative; height: 100%; }
    .art > canvas { left: 0; z-index: 0; } .name, .hut { z-index: 1; }
    /* 还没展开的那一卷：看得见它，就知道后面还有。点一下往那边展开 */
    .rod { position: absolute; z-index: 2; top: 84px; bottom: 0; width: 20px; border-radius: 3px 3px 0 0; opacity: 0; pointer-events: none; transition: opacity var(--time-calm);
      background: linear-gradient(90deg, transparent, rgb(0 0 0 / 0.2) 24%, color-mix(in srgb, var(--surface) 72%, #000) 26%, color-mix(in srgb, var(--surface) 82%, #fff) 52%, var(--surface) 68%, color-mix(in srgb, var(--surface) 70%, #000)); }
    .rod.end { right: ${NOTE - 6}px; } .rod.start { left: 0; transform: scaleX(-1); }
    .rod.on { opacity: 1; pointer-events: auto; }
    .rod::after { content: ''; position: absolute; left: -15px; top: 50%; width: 7px; height: 7px; border: solid var(--ink-2); border-width: 1.5px 1.5px 0 0; transform: translateY(-50%) rotate(45deg); }
    input { all: unset; position: absolute; z-index: 3; left: 18px; top: 12px; width: 190px; height: 32px; line-height: 32px; box-sizing: border-box; border-bottom: 1px solid var(--rule); font: 15px/32px var(--font-label); color: var(--ink); padding: 0 2px; caret-color: var(--caret); }
    input::placeholder { color: var(--ink-2); }
    input:focus { border-color: var(--ink-2); }
    .name { position: absolute; transform: translateX(-50%); font: 500 15px var(--font-number); color: var(--ink-2); white-space: nowrap; }
    .hut { position: absolute; width: 40px; height: 40px; margin: -20px 0 0 -20px; transition: opacity var(--time-quick); }
    .hut::before { content: ''; position: absolute; left: 50%; top: 50%; width: 60px; height: 60px; margin: -30px 0 0 -30px; border-radius: 50%; background: radial-gradient(circle, color-mix(in srgb, var(--flame) 90%, transparent), color-mix(in srgb, var(--flame) 36%, transparent) 34%, transparent 68%); opacity: calc(0.16 + var(--bright) * 0.5); scale: calc(0.55 + var(--bright) * 0.45); }
    .hut svg { position: absolute; left: 50%; top: 50%; width: 24px; height: 20px; margin: -12px 0 0 -12px; overflow: visible; }
    .roof { fill: var(--house); stroke: var(--eave); stroke-width: 0.8; } .pane { fill: var(--flame); opacity: calc(0.35 + var(--bright) * 0.65); } .bar { fill: #fff3cf; opacity: calc((0.35 + var(--bright) * 0.65) * 0.8); }
    .hut { --flame: #ffb040; }
    .hut span { position: absolute; left: 32px; max-width: calc(var(--room) + 16px); box-sizing: border-box; top: 50%; transform: translateY(-50%); white-space: nowrap; font: 500 13px/1.35 inherit; font-size: 13px; line-height: 1.35; font-weight: 500; color: var(--ink); padding: 4px 10px; margin-left: -2px; background: radial-gradient(closest-side, color-mix(in srgb, var(--surface) 88%, transparent) 56%, transparent); text-shadow: 0 0 3px var(--surface), 0 0 6px var(--surface); }
    .hut em, .hut i { display: block; font-style: normal; font-weight: 400; font-size: 12.5px; color: var(--low); } .hut i { font-size: 12px; color: var(--ink-2); }
    .hut:hover span, .hut[data-aim] span { color: var(--strong); }
    .hut[data-aim]:not([aria-selected=true]) span::after { content: ''; position: absolute; inset: 0; background: var(--ink); mask: ${RING} center / 100% 100% no-repeat; opacity: 0.85; }
    .hut b { display: block; font-weight: inherit; overflow: hidden; text-overflow: ellipsis; }
    .hut[aria-selected=true] { --flame: var(--seal); --bright: 1; } .hut[aria-selected=true] span { color: var(--hot); font-weight: 600; }
    .hut:disabled { opacity: 0.22; }
    .hut.busy svg { animation: wink 0.9s ease-in-out infinite alternate; }
    @keyframes wink { to { opacity: 0.35; } }
    .tell { position: absolute; z-index: 3; right: 20px; top: 12px; left: 224px; display: grid; justify-items: end; line-height: 1.4; color: var(--ink-2); pointer-events: none; }
    .tell b { font: 500 22px/1.3 var(--font-number); color: var(--strong); max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .tell .low { color: var(--low); }
    .tell i { font: 15px/1.5 var(--font-label); font-style: normal; } .tell i.up { writing-mode: vertical-rl; letter-spacing: 0.14em; margin-top: 10px; max-height: 270px; }
    .tell i.flat { font-family: inherit; font-size: 12.5px; max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .tell .wrong { max-width: 220px; text-align: right; }
  `,
  mount(ctx, first) {
    let view = first;
    let hover = null;
    let plan = null;
    let shape = '';
    const art = ctx.el('div.art', { role: 'listbox' });
    const roll = ctx.el('div.roll', {}, art);
    const input = ctx.el('input', { type: 'text', 'data-focus': true, spellcheck: 'false', autocomplete: 'off' });
    const tell = ctx.el('div.tell', { 'aria-live': 'polite' });
    const rods = ['start', 'end'].map((side) => ctx.el(`div.rod.${side}`, { 'aria-hidden': 'true' }));
    const box = ctx.el('section.pop', { role: 'dialog' }, roll, ...rods, input, tell);
    ctx.root.append(box);

    // 手卷只画一张，不动：展开、换天色时才重画
    const scene = createView(ctx, art, {
      programs: { hills: HILLS, mist: MIST },
      paint(g, w, h, { pen, live, board }) {
        if (!plan) return;
        const p = palette(ctx.sky);
        if (!live) { stillHills(g, w, h, plan.data, p, { mist: h * 0.9 }); return; }
        const colors = inkColors(p);
        pen.texture('ridge', plan.data, COUNT, 4);
        pen.bake(['one', 'two'], 'hills', w, h, board.scale, { Z: 'ridge', GOLD: p.g.gold, DK: p.dark });
        pen.onto(g, 'mist', 0, 0, w, h, board.scale, { Z: 'ridge', A1: 'one', A2: 'two', HB: Math.round(h * board.scale), F: [h * 0.9, h * 0.13, 0, 0], M: [0, 0, 0, 0], D1: [0, 0, 0, 0], D2: [0, 0, 0, 0], SL: [-9000, 0, 1, 0], ...colors });
      },
    });
    const free = useFonts(ctx, FONTS);
    const door = createDoor(ctx, box, scene, () => { scene.show(); more(); art.querySelector('[data-aim], [aria-selected=true]')?.scrollIntoView({ block: 'nearest', inline: 'center' }); });
    ctx.on(input, 'input', () => ctx.do.search(input.value));
    ctx.on(art, 'click', (event) => { const id = event.target.closest('[data-pick]')?.dataset.pick; if (id) ctx.do.pick(id); });
    ctx.on(art, 'pointerover', (event) => { hover = event.target.closest('[data-pick]')?.dataset.pick ?? null; say(); });
    ctx.on(art, 'pointerleave', () => { hover = null; say(); });
    ctx.on(roll, 'wheel', (event) => { if (event.deltaY && !event.deltaX && roll.scrollWidth > roll.clientWidth) { roll.scrollLeft += event.deltaY; event.preventDefault(); } }, { passive: false }); // 竖着滚也当成展开手卷

    const left = (model) => ctx.t(`${view.words.left} ${model.left}%`, `${model.left}% ${view.words.left}`);
    const all = () => view.groups.flatMap((group) => group.models);
    const more = () => {
      const [at, far] = [roll.scrollLeft, roll.scrollWidth - roll.clientWidth];
      rods[0].classList.toggle('on', at > 4);
      rods[1].classList.toggle('on', at < far - 4);
    };
    ctx.on(roll, 'scroll', more);
    rods.forEach((rod, i) => ctx.on(rod, 'click', () => roll.scrollBy({ left: (i ? 1 : -1) * roll.clientWidth * 0.7, behavior: ctx.motion === 'still' ? 'auto' : 'smooth' })));
    const HUT = '<svg viewBox="-12 -10 24 20" aria-hidden="true"><path class="roof" d="M-9-3Q-4-5 0-9.500Q4-5 9-3L6.500-2.600V5H-6.500V-2.600Z"/><path class="pane" d="M-3.600-2h7.200v6h-7.200z"/><path class="bar" d="M-2.200-.8h1.800v3.800h-1.800zM.5-.8h1.800v3.800H.5z"/></svg><span><b></b></span>';
    function fill() {
      const room = Math.min(WIDE, ctx.place.pane.width - 20) - NOTE;
      const key = JSON.stringify([room, view.groups.map((group) => [group.vendor, group.models.map((model) => model.id)])]);
      const models = new Map(all().map((model) => [model.id, model]));
      if (key !== shape) {
        shape = key;
        plan = scroll(view.groups, room);
        box.classList.toggle('long', plan.long);
        art.style.width = `${plan.width}px`;
        for (const node of art.querySelectorAll('.name, .hut')) node.remove();
        for (const hill of plan.hills) {
          const summit = Math.min(...[-20, 0, 20].map((d) => plan.data[hill.layer * COUNT + Math.round((hill.at + d) / plan.width * (COUNT - 1))]), ...hill.models.slice(0, 1).map((model) => plan.huts.get(model.id).y - 12));
          const node = ctx.el('span.name', { text: hill.vendor });
          Object.assign(node.style, { left: `${hill.at}px`, top: `${Math.max(56, summit - 28)}px` });
          art.append(node);
        }
        for (const [id, hut] of plan.huts) {
          const node = ctx.el('button.hut', { type: 'button', role: 'option', 'data-pick': id });
          node.innerHTML = HUT;
          Object.assign(node.style, { left: `${hut.x}px`, top: `${hut.y}px` });
          node.style.setProperty('--room', `${hut.room}px`);
          node.dataset.vendor = hut.vendor;
          art.append(node);
        }
        scene.draw();
      }
      for (const node of art.querySelectorAll('.hut')) {
        const model = models.get(node.dataset.pick);
        node.setAttribute('aria-selected', String(model.on));
        node.toggleAttribute('data-aim', model.id === view.aim);
        node.disabled = !model.match;
        node.classList.toggle('busy', view.busy === model.id);
        node.style.setProperty('--bright', model.on ? 1 : model.left === null ? 0.7 : (model.left / 100).toFixed(2));
        const label = node.lastChild;
        const { name, note } = shortName(model.name, node.dataset.vendor);
        label.firstChild.textContent = name;
        node.title = model.name;
        for (const old of label.querySelectorAll('em, i')) old.remove();
        if (note) label.append(ctx.el('i', { text: note }));
        if (model.low) label.append(ctx.el('em', { text: left(model) }));
        node.setAttribute('aria-label', [model.name, model.left !== null && left(model)].filter(Boolean).join(ctx.t('，', ', ')));
      }
      house();
      more();
    }
    function house() { const p = palette(ctx.sky); box.style.setProperty('--house', p.dark ? '#0b0b0c' : p.g.ink); box.style.setProperty('--eave', p.dark ? p.g.rim : 'transparent'); box.style.backgroundImage = `url(${paper(ctx.root.host.ownerDocument, p)})`; }
    function say() {
      const { words } = view;
      const model = all().find((item) => item.id === (hover ?? view.aim));
      const upright = model?.hint && /^[\u3000-\u9fff\uff00-\uffef、，。]{1,18}$/.test(model.hint); // 短的中文说明竖着题，别的横着写
      tell.replaceChildren(...(view.error ? [ctx.el('p.wrong', { text: view.error })] : !model ? [ctx.el('span', { text: words.none })] : [
        ctx.el('b', { text: model.name }), model.left !== null && ctx.el(`span${model.low ? '.low' : ''}`, { text: left(model) }), model.hint && ctx.el(`i.${upright ? 'up' : 'flat'}`, { text: model.hint }),
      ].filter(Boolean)));
    }
    watchScale(ctx, () => scene.draw());
    return {
      update(next) {
        view = next;
        if (next.open) {
          box.setAttribute('aria-label', next.words.title);
          input.placeholder = next.words.search;
          input.setAttribute('aria-label', next.words.search);
          if (input.value !== next.query) input.value = next.query;
          layPanel(ctx, box, WIDE);
          fill();
          say();
        }
        door.set(next.open);
      },
      place() { if (view.open) { layPanel(ctx, box, WIDE); fill(); } scene.draw(); },
      recolor() { house(); scene.draw(); },
      unmount() { scene.hide(); free(); },
    };
  },
};

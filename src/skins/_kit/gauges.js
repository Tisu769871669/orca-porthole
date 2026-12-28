// 读数条：额度、上下文、速率、缓存、模型、强度，排在工具栏空着的那一段，靠右。三套排法一样，字体和样子各写各的。
import { useFonts } from './fonts.js';
import { mark } from './marks.js';
import { morph } from './morph.js';

const CSS = `
  button { all: unset; cursor: pointer; pointer-events: auto; white-space: nowrap; flex: none; border-radius: var(--round-2); }
  button:focus-visible { outline: 1.5px solid var(--accent); outline-offset: -1px; }
  button > * { pointer-events: none; } /* 按下时点中的始终是按钮，里面的字怎么换都不丢点击 */
  b { font: var(--figure) var(--font-number); color: var(--desk-ink); font-variant-numeric: lining-nums tabular-nums; }
  em { font-style: normal; font-size: 0.62em; margin-left: 1px; color: var(--desk); }
  .row { position: absolute; display: flex; align-items: center; justify-content: flex-end; gap: 4px; overflow: hidden; font-size: 13px; color: var(--desk); }
  .row button { height: 28px; padding: 0 7px; display: flex; align-items: baseline; gap: 4px; line-height: 28px; transition: background var(--time-quick), color var(--time-quick); }
  .row button:hover, .row button[aria-expanded=true] { background: var(--hover); color: var(--desk-ink); }
  .low, .low b, .low em, .full, .full b, .full em { color: var(--hot) !important; }
  .stale { opacity: 0.65; }
  .model, .effort i { color: var(--desk-ink); }
  .row .model { max-width: 100%; box-sizing: border-box; }
  .model span { overflow: hidden; text-overflow: ellipsis; }
  .effort i { font-style: normal; }
  .mark { width: 14px; height: 14px; margin-right: 2px; align-self: center; color: var(--desk); }
  .mark svg { display: block; }
  .afloat { position: absolute; }
`;

/**
 * @param afloat 上下文的数字不排在这一行，另外摆：(place, level) => ({ left, top })
 */
export function gauges({ fonts = [], css = '', afloat = null }) {
  return {
    slot: 'pane',
    css: CSS + css,
    mount(ctx) {
      ctx.hide('model-button', 'usage-ring');
      const row = ctx.el('div.row');
      const level = afloat ? ctx.el('button.afloat', { type: 'button', 'data-open': 'quota' }) : null;
      ctx.root.append(...[level, row].filter(Boolean));
      const free = useFonts(ctx, fonts, () => { if (!row.hidden) ctx.fit(row); });
      // 模型、强度晚一步报上来时，这一排会变宽、把按钮推开。按下和松手之间赶上了，点击落在整排上，照按下时点中的那个算。
      let held = null;
      const under = (event) => event.target.closest('[data-open]')?.dataset.open ?? null;
      for (const node of [row, level]) {
        if (!node) continue;
        ctx.on(node, 'pointerdown', (event) => { held = under(event); });
        ctx.on(node, 'click', (event) => { const open = under(event) ?? held; held = null; if (open) ctx.do.toggle(open); });
      }
      let view = null;

      const number = (value, unit = '%') => ctx.el('b', { text: value }, unit && ctx.el('em', { text: unit }));
      const item = (rank, open, title, names, ...inside) => ctx.el('button', { type: 'button', 'data-key': names[0], 'data-rank': rank, 'data-open': open, title, class: names.filter(Boolean).join(' '), 'aria-expanded': String(view.open === open) }, ...inside);
      function lay() {
        const { tools, frame } = ctx.place;
        row.hidden = !tools;
        if (tools) { Object.assign(row.style, { left: `${tools.left}px`, top: `${tools.top}px`, width: `${tools.width}px`, height: `${tools.height}px` }); ctx.fit(row); }
        if (!level) return;
        level.hidden = !frame || view.level === null || !view.show.includes('level');
        if (frame) { const at = afloat(ctx.place, view.level); Object.assign(level.style, { left: `${at.left}px`, top: `${at.top}px` }); }
      }
      return {
        update(next, before) {
          view = next;
          const { words, show } = view;
          const quota = show.includes('quota') ? view.quota : [];
          const known = show.includes('level') && view.level !== null;
          morph(row, [
            // 这一行靠右排：时有时无的放最左，出来进去都不推着别的走
            show.includes('speed') && view.speed !== null && item(3, 'quota', words.quota, ['speed'], number(view.speed, ''), ctx.el('span', { text: words.speed })),
            show.includes('cache') && view.cache !== null && item(4, 'quota', words.quota, ['cache', view.lost && 'stale'], number(view.cache), ctx.el('span', { text: words.cache })),
            ...quota.map((slot, i) => item(2 + i / 2, 'quota', words.quota, [`slot${i}`, slot.low && 'low', slot.stale && 'stale'], ...ctx.t([!i && ctx.el('span', { text: words.left }), number(slot.left), ctx.el('span', { text: slot.name })], [ctx.el('span', { text: slot.name }), number(slot.left), !i && ctx.el('span', { text: words.left })]))),
            !level && known && item(view.full ? 0.5 : 1.5, 'quota', words.quota, ['level', view.full && 'full', view.lost && 'stale'], number(view.level), ctx.el('span', { text: words.level })),
            item(0, 'models', words.models, ['model'], mark(ctx, view.model.vendor), ctx.el('span', { text: view.model.name })),
            view.effort && item(1, 'effort', words.effort, ['effort'], ctx.el('span', { text: words.effort }), ctx.el('i', { text: view.effort.label })),
          ].filter(Boolean));
          if (level) {
            level.classList.toggle('full', view.full);
            level.classList.toggle('stale', view.lost);
            level.classList.toggle('slide', Boolean(before) && before.level !== view.level && ctx.motion !== 'still');
            level.title = words.quota;
            level.setAttribute('aria-expanded', String(view.open === 'quota'));
            if (known) level.replaceChildren(number(view.level), ctx.el('span', { text: words.level }));
          }
          lay();
        },
        place() { level?.classList.remove('slide'); if (view) lay(); },
        unmount: free,
      };
    },
  };
}

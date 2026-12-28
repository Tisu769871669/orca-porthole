// 朴素画法：一行字，放在工具栏空着的那一段里，靠右排。装不下时次要的先收起来。
import { STEADY, keepButtons } from '../box.js';

export default {
  slot: 'tools',
  css: `${STEADY}
    .row { position: absolute; inset: 0; display: flex; align-items: center; justify-content: flex-end; gap: var(--space-4); overflow: hidden; white-space: nowrap; font-size: var(--text-1); color: var(--ink-2); }
    button { all: unset; cursor: pointer; pointer-events: auto; flex: none; padding: 4px 6px; border-radius: var(--round-1); }
    button:hover, button[aria-expanded=true] { background: var(--raised); color: var(--ink); }
    b { font: 600 var(--text-2) var(--font-number); color: var(--ink); }
    .low b, .full, .full b { color: var(--warn); }
    .stale { opacity: 0.6; }
    .model { flex: 0 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; color: var(--ink); }
  `,
  mount(ctx) {
    ctx.hide('model-button', 'usage-ring');
    const row = ctx.el('div.row');
    ctx.root.append(row);
    // 按下和松手之间按钮被推开了，点击会落在整排上，照按下时点中的算。
    let held = null;
    const under = (event) => event.target.closest('[data-open]')?.dataset.open ?? null;
    ctx.on(row, 'pointerdown', (event) => { held = under(event); });
    ctx.on(row, 'click', (event) => { const open = under(event) ?? held; held = null; if (open) ctx.do.toggle(open); });
    return {
      update(view) {
        const { words, show } = view;
        const item = (key, rank, open, title, classes, before, value = '', after = '') => ({
          key, parts: [['span', before], ['b', value], ['span', after]],
          attrs: { class: classes.filter(Boolean).join(' '), 'data-rank': rank, 'data-open': open, title, 'aria-expanded': String(view.open === open) },
        });
        keepButtons(ctx, row, [
          show.includes('cache') && view.cache !== null && item('cache', 4, 'quota', words.quota, ['cache', view.lost && 'stale'], `${words.cache} `, view.cache, '%'),
          show.includes('speed') && view.speed !== null && item('speed', 3, 'quota', words.quota, ['speed'], '', view.speed, ` ${words.speed}`),
          ...(show.includes('quota') ? view.quota : []).map((slot, i) => item(`slot${i}`, 2 + i / 2, 'quota', words.quota, ['slot', slot.low && 'low', slot.stale && 'stale'], `${slot.name} ${words.left} `, slot.left, '%')),
          show.includes('level') && view.level !== null && item('level', view.full ? 0.5 : 1.5, 'quota', words.quota, ['level', view.full && 'full', view.lost && 'stale'], '', view.level, `% ${words.level}`),
          view.effort && item('effort', 1, 'effort', words.effort, ['effort'], `${words.effort} ${view.effort.label}`),
          view.model && item('model', 0, 'models', words.models, ['model'], view.model.name),
        ].filter(Boolean));
        ctx.fit(row);
      },
      place: () => ctx.fit(row),
    };
  },
};

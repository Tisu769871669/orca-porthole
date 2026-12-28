// 朴素画法：一排按钮，几档就几个。
import { BOX, layBox } from '../box.js';

export default {
  slot: 'pane',
  css: `${BOX}
    .stops { display: flex; flex-wrap: wrap; gap: 6px; margin-top: var(--space-3); }
    button { all: unset; cursor: pointer; flex: 1 0 auto; text-align: center; padding: 6px 10px; border: 1px solid var(--line); border-radius: var(--round-1); }
    button[aria-checked=true] { background: var(--accent); color: var(--on-accent); }
    button[data-aim] { outline: 2px solid var(--ink); outline-offset: 1px; }
    .ends { display: flex; justify-content: space-between; margin-top: 6px; color: var(--ink-3); font-size: var(--text-1); }
  `,
  mount(ctx) {
    const title = ctx.el('div');
    const stops = ctx.el('div.stops', { role: 'radiogroup' });
    const ends = ctx.el('div.ends');
    const note = ctx.el('p.note');
    const box = ctx.el('div.box', { role: 'dialog' }, title, stops, ends, note);
    ctx.root.append(box);
    ctx.on(stops, 'click', (event) => { const id = event.target.dataset.pick; if (id) ctx.do.pick(id); });
    return {
      update(view) {
        box.hidden = !view.open;
        if (!view.open) return;
        const { words } = view;
        box.setAttribute('aria-label', words.title);
        title.textContent = `${words.title}${view.model ? ` · ${view.model}` : ''}`;
        stops.replaceChildren(...view.stops.map((stop, i) => ctx.el('button', { type: 'button', role: 'radio', text: stop.label + (view.busy === stop.value ? ' …' : ''), 'data-pick': stop.value, 'aria-checked': String(i === view.at), 'data-aim': stop.value === view.aim })));
        ends.replaceChildren(...(view.stops.length ? [ctx.el('span', { text: words.low }), ctx.el('span', { text: words.high })] : [ctx.el('span', { text: words.none })]));
        note.textContent = view.error ?? '';
        layBox(ctx, box, 380);
      },
      place: () => layBox(ctx, box, 380),
    };
  },
};

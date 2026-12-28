// 朴素画法：一家一栏的名单，上面一个搜索框。
import { BOX, layBox } from '../box.js';

export default {
  slot: 'pane',
  css: `${BOX}
    input { all: unset; display: block; width: 100%; padding: 6px 10px; margin-bottom: var(--space-3); background: var(--raised); border-radius: var(--round-1); color: var(--ink); }
    input::placeholder { color: var(--ink-3); }
    .groups { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: var(--space-4); }
    h4 { margin: 0 0 4px; font-size: var(--text-1); font-weight: 400; color: var(--ink-3); }
    .groups button { all: unset; display: block; width: 100%; cursor: pointer; padding: 5px 8px; border-radius: var(--round-1); }
    .groups button:hover { background: var(--raised); }
    .groups button[aria-selected=true] { color: var(--accent); font-weight: 600; }
    .groups button[data-aim] { outline: 1px solid var(--accent); }
    .groups button:disabled { opacity: 0.35; }
    small { display: block; font-size: var(--text-1); font-weight: 400; color: var(--ink-3); }
    small.low { color: var(--warn); }
  `,
  mount(ctx) {
    const field = ctx.el('input', { 'data-focus': true, spellcheck: 'false' });
    const groups = ctx.el('div.groups', { role: 'listbox' });
    const note = ctx.el('p.note');
    const box = ctx.el('div.box', { role: 'dialog' }, field, groups, note);
    ctx.root.append(box);
    ctx.on(field, 'input', () => ctx.do.search(field.value));
    ctx.on(groups, 'click', (event) => { const id = event.target.closest('[data-pick]')?.dataset.pick; if (id) ctx.do.pick(id); });
    return {
      update(view) {
        box.hidden = !view.open;
        if (!view.open) return;
        const { words } = view;
        box.setAttribute('aria-label', words.title);
        field.placeholder = words.search;
        if (field.value !== view.query) field.value = view.query;
        groups.replaceChildren(...view.groups.map(({ vendor, models }) => ctx.el('div', {}, ctx.el('h4', { text: vendor }), ...models.map((model) => ctx.el('button', {
          type: 'button', role: 'option', 'data-pick': model.id, 'aria-selected': String(model.on), disabled: !model.match, 'data-aim': model.id === view.aim, title: model.hint,
        }, model.name + (view.busy === model.id ? ' …' : ''), model.left !== null && ctx.el(`small${model.low ? '.low' : ''}`, { text: `${words.left} ${model.left}%` }), model.hint && ctx.el('small', { text: model.hint }))))));
        note.textContent = view.error ?? (view.aim === null ? words.none : '');
        layBox(ctx, box, 460);
      },
      place: () => layBox(ctx, box, 460),
    };
  },
};

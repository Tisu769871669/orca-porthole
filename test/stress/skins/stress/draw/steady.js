export default {
  slot: 'above', css: '.t { position: absolute; left: 0; bottom: 2px; color: var(--ink-2); font-size: var(--text-1); }',
  mount(ctx) {
    const node = ctx.el('span.t');
    ctx.root.append(node);
    window.__steady = { do: ctx.do, updates: 0, view: null };
    return { update(view) { window.__steady.updates += 1; window.__steady.view = view; node.textContent = `steady ${view.now}`; }, unmount() { delete window.__steady; } };
  },
};

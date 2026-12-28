export default {
  slot: 'window',
  css: '.row { position: absolute; left: 50%; bottom: 30px; display: flex; gap: 6px; } i { width: 10px; height: 10px; border-radius: 9px; background: var(--think); } i[data-state=wait] { background: var(--wait); } i[data-state=done] { background: var(--done); }',
  mount(ctx) {
    const row = ctx.el('div.row');
    ctx.root.append(row);
    return { update(view) { row.replaceChildren(...view.all.slice(0, 4).map((item) => ctx.el('i', { 'data-id': item.id, 'data-state': item.state }))); } };
  },
};

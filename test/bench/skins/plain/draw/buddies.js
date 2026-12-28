// 朴素画法：输入框上沿一排小圆片，Claude 的是方的。颜色说状态，点一下去那个对话。
export default {
  slot: 'above',
  css: `
    .row { position: absolute; left: 0; bottom: 12px; display: flex; align-items: center; gap: 6px; font-size: var(--text-1); color: var(--ink-2); }
    button { all: unset; cursor: pointer; pointer-events: auto; max-width: 150px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; padding: 2px 8px;
      background: var(--raised); border: 2px solid var(--line-strong); border-radius: var(--round-full); }
    button[data-kind=claude] { border-radius: 2px; }
    button[data-state=busy] { border-color: var(--think); } button[data-state=waiting] { border-color: var(--wait); }
    button[data-state=done] { border-color: var(--done); } button[data-state=leave] { opacity: 0.4; }
  `,
  mount(ctx) {
    ctx.headroom(38);
    const row = ctx.el('div.row');
    ctx.root.append(row);
    ctx.on(row, 'click', (event) => { const { id } = event.target.dataset; if (id) ctx.do.visit(id); });
    return {
      update(view) {
        row.replaceChildren(
          ...view.list.map((one) => ctx.el('button', { type: 'button', text: `${one.self ? '★ ' : ''}${one.say || one.state}`, title: one.title, 'data-id': one.id, 'data-state': one.state, 'data-kind': one.kind })),
          ...(view.more ? [ctx.el('span', { text: `+${view.more}` })] : []),
        );
      },
    };
  },
};

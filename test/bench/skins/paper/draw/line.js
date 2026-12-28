export default {
  slot: 'frame',
  css: `
    .line { position: absolute; inset: 0; border-top: 2px solid var(--accent); border-radius: var(--round-3); }
    .line[data-now=wait] { border-color: var(--wait); }
    .level { position: absolute; left: 0; bottom: 0; height: 2px; background: var(--think); }
    img { position: absolute; right: 60px; top: 6px; width: 16px; height: 16px; }
  `,
  mount(ctx) {
    const level = ctx.el('div.level');
    const line = ctx.el('div.line', {}, level, ctx.el('img', { src: ctx.url('dot.png'), alt: '' }));
    ctx.root.append(line);
    return { update(view) { line.dataset.now = view.now; level.style.width = `${view.level}%`; } };
  },
};

export default { slot: 'above', mount(ctx) { ctx.root.append(ctx.el('i', { text: 'x' })); return { unmount() { throw new Error('收尾时坏了'); } }; } };

export default { slot: 'frame', mount(ctx) { let n = 0; ctx.animate(() => { n += 1; if (n > 3) throw new Error('动到一半坏了'); }); } };

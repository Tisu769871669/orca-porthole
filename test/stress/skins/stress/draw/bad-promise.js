export default { slot: 'above', mount() { window.addEventListener('stress-poke', async () => { await null; throw new Error('异步里坏了'); }, { once: true }); } };

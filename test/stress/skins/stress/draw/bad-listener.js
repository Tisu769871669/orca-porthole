// 自己加的监听，没走 ctx.on，内核包不住；要靠脚本网址认出是谁。
export default { slot: 'above', mount() { window.addEventListener('stress-poke', () => { throw new Error('监听里坏了'); }, { once: true }); } };

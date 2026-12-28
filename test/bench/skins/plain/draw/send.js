// 朴素画法：一个圈套在发送键上。不能发是灰的，能发是实的，生成时是方的。
export default {
  slot: 'send',
  css: `
    .key { position: absolute; inset: -3px; border: 2px solid var(--line-strong); border-radius: var(--round-full); }
    .key[data-button=send] { border-color: var(--accent); }
    .key[data-button=stop] { border-color: var(--write); border-radius: var(--round-1); }
    .key[data-button=stop][data-now=think] { border-color: var(--think); }
  `,
  mount(ctx) {
    const key = ctx.el('div.key');
    ctx.root.append(key);
    return { update({ button, now, ask }) { Object.assign(key.dataset, { button, now, ask: ask ?? '' }); } };
  },
};

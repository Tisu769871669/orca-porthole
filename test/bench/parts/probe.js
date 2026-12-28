// 测试部件：在输入框上沿用一行字写出现在是哪个时刻、上下文用了多少、几个 agent 在干活。
// 它只证明整条链路是通的，不在 src/ 里，正式版不会带上。
const NAMES = {
  idle: ['空闲', 'Idle'], think: ['思考', 'Thinking'], write: ['出字', 'Writing'],
  wait: ['等你批准', 'Needs you'], done: ['做完', 'Done'], fail: ['出错', 'Failed'],
};

export default {
  id: 'probe',
  scope: 'chat',
  needs: ['moment', 'context', 'speed', 'agents', 'language'],

  view({ moment, context, speed, agents }, { t }) {
    const rate = speed?.now ?? speed?.average;
    return {
      now: moment.name,
      text: moment.ask === 'question' ? t('等你回答', 'Asks you') : t(...NAMES[moment.name]),
      context: `${t('上下文', 'Context')} ${context?.percent == null ? '—' : `${context.percent}%`}`,
      speed: rate == null ? '' : `${rate} token/s`,
      agents: agents.known ? t(`${agents.working} 个在干活`, `${agents.working} working`) : t('agent 读不到', 'agents unknown'),
    };
  },

  // 自带的朴素画法：哪套皮肤都没画它时用这个。
  fallback: {
    slot: 'above',
    css: `
      .line { position: absolute; right: var(--space-4); bottom: var(--space-2); display: flex; gap: var(--space-3);
        font-size: var(--text-1); line-height: 1.4; color: var(--ink-2); white-space: nowrap; font-variant-numeric: tabular-nums; }
      [data-now=think] { color: var(--think); } [data-now=write] { color: var(--write); } [data-now=wait] { color: var(--wait); }
      [data-now=done] { color: var(--done); } [data-now=fail] { color: var(--fail); }
    `,
    mount(ctx) {
      const cells = { text: ctx.el('span'), context: ctx.el('span'), speed: ctx.el('span'), agents: ctx.el('span') };
      ctx.root.append(ctx.el('div.line', {}, ...Object.values(cells)));
      return {
        update(view) {
          cells.text.dataset.now = view.now;
          for (const [name, node] of Object.entries(cells)) node.textContent = view[name];
        },
      };
    },
  },
};

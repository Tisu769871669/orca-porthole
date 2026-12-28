// 推理强度：这个模型有几档就给几档，从低到高照 Orca 给的顺序。
// agent 还在写时换到没去过的模型，Orca 要等再说一句话才知道有几档。这和“真没有强度”是两回事，别说混。
import { pickOption } from '../shared/choose.mjs';
import { effortName } from '../shared/effort-name.mjs';

export default {
  id: 'effort',
  scope: 'chat',
  panel: { up: 'next' }, // 往上是更高
  needs: ['options', 'panel', 'language'],
  when: (settings) => settings.modelPicker === 'suite',
  start: { aim: null, busy: null, error: null, asking: false },

  view({ options, panel }, { t, mine }) {
    const stops = (options?.efforts ?? []).map((item) => ({ value: item.value, label: effortName(item, t) }));
    const at = stops.findIndex((stop) => stop.value === options?.effort);
    const none = mine.asking ? t('正在问有几档…', 'Checking its levels…')
      : options?.effortsKnown ? t('这个模型没有强度可调', 'This model has no effort levels')
        : t('再说一句话，就知道有几档了', 'Send one more message to see its levels');
    return {
      open: panel === 'effort',
      stops,
      at: at < 0 ? null : at,
      model: options?.model?.label ?? null,
      aim: stops.some((stop) => stop.value === mine.aim) ? mine.aim : at < 0 ? null : stops[at].value,
      busy: mine.busy, error: mine.error,
      words: { title: t('推理强度', 'Reasoning effort'), low: t('更快', 'Faster'), high: t('想得更久', 'Thinks longer'), none },
    };
  },

  actions: (ctx) => ({
    async opened() {
      if (ctx.state.options?.effortsKnown) return;
      ctx.keep({ asking: true });
      await ctx.act.refreshOptions(); // 问不到也只是回一句 ok: false
      ctx.keep({ asking: false });
    },
    pick: (value) => (value === ctx.state.options?.effort ? ctx.panel.close() : pickOption('effort', value, ctx)),
  }),
};

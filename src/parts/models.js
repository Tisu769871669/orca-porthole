// 选模型：这个对话真能选的，按哪家分开。直接打字就能搜，选了马上换。
import { pickOption } from '../shared/choose.mjs';
import { isLow } from '../shared/reading.mjs';
import { leftOf, planOf, vendorOf, windowsFor } from '../shared/vendors.mjs';

const loose = (text) => String(text ?? '').toLowerCase().replace(/[\s._-]+/g, '');

export default {
  id: 'models',
  scope: 'chat',
  panel: true,
  needs: ['options', 'chat', 'quota', 'panel', 'language'],
  when: (settings) => settings.modelPicker === 'suite',
  start: { query: '', aim: null, busy: null, error: null },

  view({ options, chat, quota, panel }, { t, mine }) {
    const plan = planOf(quota, chat);
    const wanted = loose(mine.query);
    const groups = new Map();
    const matched = [];
    for (const model of options?.models ?? []) {
      const vendor = vendorOf(model, chat?.agent);
      const left = leftOf(windowsFor(plan, model));
      const match = !wanted || [model.label, model.id, vendor].some((text) => loose(text).includes(wanted));
      if (!groups.has(vendor)) groups.set(vendor, []);
      groups.get(vendor).push({ id: model.id, name: model.label, hint: model.hint, left, low: isLow(left), on: model.id === options.model?.id, match });
      if (match) matched.push(model.id);
    }
    // 键盘停在哪个上：自己移过的 → 正在用的 → 第一个对得上的。
    const aim = [mine.aim, options?.model?.id, matched[0]].find((id) => matched.includes(id)) ?? null;
    return {
      open: panel === 'models',
      query: mine.query,
      groups: [...groups].map(([vendor, models]) => ({ vendor, models })),
      aim, busy: mine.busy, error: mine.error,
      words: { title: t('选模型', 'Choose model'), search: t('搜模型', 'Search models'), none: t('没有对得上的', 'No match'), left: t('剩', 'left') },
    };
  },

  actions: (ctx) => ({
    search: (text) => ctx.keep({ query: String(text).slice(0, 60), aim: null, error: null }),
    pick: (id) => (id === ctx.state.options?.model?.id ? ctx.panel.close() : pickOption('model', id, ctx)),
  }),
};

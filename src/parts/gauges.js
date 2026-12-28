// 读数条：额度、上下文、速率、缓存，加上现在的模型和强度。点一下开对应的面板。
import { effortName } from '../shared/effort-name.mjs';
import { isFull, levelOf } from '../shared/level.mjs';
import { nameOf } from '../shared/names.mjs';
import { isLow, isStale, spanOf, windowName } from '../shared/reading.mjs';
import { planOf, vendorOf, windowsFor } from '../shared/vendors.mjs';

const NAMES = { quota: 'quota', context: 'level', speed: 'speed', cache: 'cache' }; // 设置里的叫法 → 这里的字段

function twoWindows(plan, model, now, t) {
  const known = windowsFor(plan, model).filter((slot) => slot.used !== null);
  const short = known.filter((slot) => spanOf(slot) <= 1440).sort((a, b) => b.used - a.used)[0];
  const long = known.filter((slot) => spanOf(slot) > 1440).sort((a, b) => b.used - a.used)[0]; // 几个长的里只写最紧的
  return [short, long].filter(Boolean).map((slot) => {
    const left = Math.max(0, Math.round(100 - slot.used));
    return { name: windowName(slot.name === 'fableWeekly' ? { name: 'weekly' } : slot, t), left, low: isLow(left), stale: isStale(slot, now) };
  });
}

/** 和 Orca 的按钮一样：它说得出现在是哪档就写，不管知不知道一共几档。 */
function effortOf(options, t) {
  // 真没有强度的不写。只有这一处和 Orca 不同：亲手选过的档位它会一直记着，换到这种模型还写在按钮上，其实不起作用。
  if (!options || (options.effortsKnown && !options.efforts.length)) return null;
  if (options.effort) return { label: effortName({ value: options.effort, label: options.effortLabel }, t) };
  return options.efforts.length ? { label: '' } : null; // 说不出是哪档（多半是刚按停）：不写档位，有得选时按钮还留着
}

export default {
  id: 'gauges',
  scope: 'chat',
  needs: ['context', 'speed', 'cache', 'options', 'link', 'chat', 'quota', 'settings', 'panel', 'minute', 'language'],

  view({ context, speed, cache, options, link, chat, quota, settings, panel }, { t, now }) {
    const model = options?.model ?? null;
    const lost = link === 'lost'; // 断着的时候，上下文、缓存还是断线前的，要说出来
    const level = levelOf(context);
    return {
      show: settings.readouts.map((name) => NAMES[name]),
      quota: twoWindows(planOf(quota, chat), model, now, t),
      level, full: isFull(level), lost,
      speed: Number.isFinite(speed?.now) ? Math.round(speed.now) : null, // 只在出字时有；平均值在额度面板里
      cache: Number.isFinite(cache?.percent) ? Math.round(cache.percent) : null,
      // 还没选过、Orca 也没说用哪个时，写 agent 的名字，点开照样能选。
      model: model ? { name: model.label, vendor: vendorOf(model, chat?.agent) } : { name: chat?.agent ? nameOf(chat.agent) : t('模型', 'Model'), vendor: chat?.agent ? vendorOf({ id: chat.agent }, chat.agent) : '' },
      effort: effortOf(options, t),
      open: panel,
      words: {
        left: t('剩', 'left'), level: lost ? t('断线前的上下文', 'Context, before disconnect') : full(level, t), speed: 'token/s', cache: lost ? t('断线前的缓存', 'Cache, before disconnect') : t('缓存', 'Cache'), effort: t('推理', 'Effort'),
        models: t('选模型', 'Choose model'), quota: t('看额度', 'See quota'),
      },
    };
  },

  actions: (ctx) => ({
    toggle(name) {
      const { state, act, panel } = ctx; // state 每次现取
      // 选模型选了“用 Orca 原来的”，或者这个对话不能直接选，就开 Orca 自己的菜单。
      if (name !== 'quota' && (state.settings.modelPicker === 'orca' || !state.options?.models.length)) return act.openModelMenu();
      return panel.toggle(name);
    },
  }),
};

const full = (level, t) => (isFull(level) ? t('该 /compact 了', 'Time to /compact') : t('上下文已用', 'Context used'));

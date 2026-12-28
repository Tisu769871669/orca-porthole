// 顶栏的入口和设置面板。七项设置都在这。总开关关了、皮肤挂不上时它也在，用自带的朴素画法。
import { TITLE } from '../identity.mjs';
import plain from './plain/settings.js';

const SKIES = [['dawn', '拂晓', 'Dawn'], ['day', '白昼', 'Day'], ['dusk', '黄昏', 'Dusk'], ['night', '深夜', 'Night']];
const READOUTS = [['quota', '额度', 'Quota'], ['context', '上下文', 'Context'], ['speed', '速率', 'Speed'], ['cache', '缓存', 'Cache']];

export default {
  id: 'settings',
  scope: 'window',
  always: true,
  panel: true,
  needs: ['settings', 'saved', 'skins', 'sky', 'panel', 'language'],
  start: { aim: null },

  view({ settings, saved, skins, sky, panel, language }, { t, mine }) {
    const one = (name, value, options) => ({ name, value, options: options.map(([id, zh, en]) => ({ value: id, label: t(zh, en), on: id === value })) });
    const follow = ['orca', 'clock'].includes(settings.sky) ? settings.sky : 'fixed';
    const now = sky ? (sky.mix < 0.5 ? sky.from : sky.to) : null;
    return {
      open: panel === 'settings',
      title: TITLE[language === 'zh' ? 'zh' : 'en'], subtitle: TITLE[language === 'zh' ? 'en' : 'zh'],
      on: settings.enabled,
      skins: skins.list.map((item) => ({ id: item.id, name: t(item.name.zh, item.name.en), on: item.id === skins.current, error: item.error && (item.retry ? t('没换成，再点一次试试', 'Didn’t switch. Click it again') : t('这套现在用不了', 'Can’t be used right now')) })),
      skies: SKIES.map(([id, zh, en]) => ({ id, name: t(zh, en), on: id === now })),
      follow: one(t('天色', 'Sky'), follow, [['fixed', '固定', 'Fixed'], ['orca', '跟 Orca 深浅', 'Match Orca'], ['clock', '跟钟点', 'Follow the clock']]),
      motion: one(t('动静', 'Motion'), settings.motion, [['lively', '活泼', 'Lively'], ['calm', '安静', 'Calm'], ['still', '静止', 'Still']]),
      buddies: { name: t('伙伴', 'Companions'), value: settings.buddies, hint: t('每个在干活的 agent 一只', 'One for each working agent') },
      show: { name: t('读数', 'Readouts'), value: settings.readouts, options: READOUTS.map(([id, zh, en]) => ({ value: id, label: t(zh, en), on: settings.readouts.includes(id) })) },
      picker: one(t('选模型', 'Model picker'), settings.modelPicker, [['suite', '用我们的', 'Ours'], ['orca', 'Orca 原来的', 'Orca’s own']]),
      language: one(t('语言', 'Language'), settings.language, [['auto', '跟 Orca', 'Match Orca'], ['zh', '中文', '中文'], ['en', 'English', 'English']]),
      saved: saved.ok ? null
        : saved.reason === 'gone' ? t('没存住：后台没在跑，重新安装一次就好', 'Not saved: the background service isn’t running. Install again to fix it')
          : saved.reason === 'disk' ? t('已经生效，但没存住，重启后会变回去', 'Applied, but not saved. It will change back after a restart')
            : t('没改成，再点一次试试', 'Didn’t change. Click it again'),
      aim: mine.aim,
      words: { on: t('开着', 'On'), off: t('关着', 'Off'), skin: t('皮肤', 'Skin'), open: t('打开设置', 'Open settings'), close: t('关上', 'Close') },
    };
  },

  actions(ctx) {
    const put = {
      on: (value) => ctx.set('enabled', value ?? !ctx.state.settings.enabled),
      buddies: (value) => ctx.set('buddies', value ?? !ctx.state.settings.buddies),
      skin: (value) => ctx.set('skin', value),
      sky: (value) => ctx.set('sky', value),
      // “固定”就停在现在这一种天色上。
      follow: (value) => ctx.set('sky', value === 'fixed' ? ctx.state.sky?.from ?? 'night' : value),
      motion: (value) => ctx.set('motion', value),
      picker: (value) => ctx.set('modelPicker', value),
      language: (value) => ctx.set('language', value),
      show(value) {
        const now = ctx.state.settings.readouts;
        ctx.set('readouts', READOUTS.map(([id]) => id).filter((id) => (id === value ? !now.includes(id) : now.includes(id))));
      },
    };
    return {
      /** 项：on skin sky follow motion buddies show picker language。开关不写值就是反过来；show 的值点一下加上、再点去掉。 */
      set: (name, value) => put[name]?.(value),
      /** 键盘和点击共用：data-pick 写成 '项' 或 '项:值'。 */
      pick(id) {
        const [name, value] = String(id).split(':');
        ctx.keep({ aim: id });
        return put[name]?.(value);
      },
      toggle: () => ctx.panel.toggle('settings'),
    };
  },

  fallback: plain,
};

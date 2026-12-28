// 额度窗口的读法：叫什么、多长、剩得多不多、旧不旧。

export const LOW_AT = 20; // 额度剩不到这么多，就算快用完
export const isLow = (left) => left !== null && left < LOW_AT;

const STALE_MS = 30 * 60_000; // 半小时没有新读数，就标成旧的
export const isStale = (slot, now) => slot.at === null || now - slot.at > STALE_MS;

// 认得的窗口和组名才翻译；agent 报来的新名字照原文写。
const NAMES = {
  session: ['五小时', '5 hours'], weekly: ['每周', 'Weekly'], fableWeekly: ['Fable 每周', 'Fable weekly'], monthly: ['每月', 'Monthly'],
  'Five Hour': ['五小时', '5 hours'], Weekly: ['每周', 'Weekly'],
  'Cursor Models': ['Cursor 模型', 'Cursor models'], 'Other Models': ['其他模型', 'Other models'], 'On-demand': ['按量付费', 'On-demand'],
  'Gemini Models': ['Gemini', 'Gemini'], 'Claude and GPT models': ['Claude 和 GPT', 'Claude and GPT'],
};
const say = (name, t) => (Object.hasOwn(NAMES, name) ? t(...NAMES[name]) : name);
/** 几个窗口合成一组的，Orca 给的名字里已经带着组名：“Gemini Models · Weekly”。 */
const inGroup = ({ name, group }) => Boolean(group) && name.startsWith(`${group} · `);
export const groupName = (slot, t) => (inGroup(slot) ? say(slot.group, t) : null);
export const windowName = (slot, t) => say(inGroup(slot) ? slot.name.slice(slot.group.length + 3) : slot.name, t);

/** 五小时那种短的，还是每周那种长的。长的画在外圈。 */
export const spanOf = (slot) => slot.minutes ?? { session: 300, weekly: 10_080, fableWeekly: 10_080, monthly: 43_200 }[slot.name] ?? 0;

// 哪个模型是哪家的、哪份额度管哪个模型。对不上就说不知道，不猜。
import { nameOf } from './names.mjs';

const VENDORS = [
  ['Claude', /\b(?:claude|opus|sonnet|haiku|fable|mythos)\b/i],
  ['OpenAI', /\b(?:gpt|codex|o[1-9])\b|openai/i],
  ['Google', /gemini|gemma/i],
  ['xAI', /\bgrok\b/i],
  ['Moonshot', /\bkimi\b|moonshot/i],
  ['Zhipu', /\bglm\b|zhipu|z\.ai/i],
  ['DeepSeek', /deepseek/i],
  ['Qwen', /\bqwen/i],
  ['MiniMax', /minimax/i],
  ['Mistral', /mistral|devstral|codestral/i],
  ['Meta', /\bllama\b|\bmuse\b/i],
];

/** 模型是哪家的。名字里看不出来，就用 “哪家/模型” 前面那截，再不行用 agent 的名字。 */
export function vendorOf({ id, label = '' }, agent = null) {
  const text = `${id} ${label}`.replaceAll('_', '-');
  const known = VENDORS.find(([, pattern]) => pattern.test(text));
  if (known) return known[0];
  const lead = /^([\w.-]+)\//.exec(id)?.[1];
  return lead ? nameOf(lead.toLowerCase()) : agent ? nameOf(agent) : '';
}

// 整个号共用一份额度的 agent：它家的模型都算在这份里。别家的模型可能走了网关，不算。
const PLANS = { claude: 'Claude', codex: 'OpenAI', gemini: 'Google', antigravity: 'Google', grok: 'xAI', kimi: 'Moonshot', muse: 'Meta', minimax: 'MiniMax' };
const COMMON = ['session', 'weekly', 'monthly'];

const plain = (text) => String(text ?? '').toLowerCase().replace(/[^a-z0-9]+/g, '');

/** 这个对话用的是哪份额度，找不到是 null。 */
export function planOf(quota, chat) {
  if (!quota?.known || !chat?.agent) return null;
  return quota.list.find((item) => item.provider === chat.agent && item.host === (chat.host ?? 'local')) ?? null;
}

/** 管着这个模型的那几个窗口。 */
export function windowsFor(plan, model) {
  if (!plan || !model) return [];
  // 按模型分开记的（Gemini、Cursor 这些），名字完全对得上才算。
  const own = plan.windows.filter((slot) => !COMMON.includes(slot.name) && slot.name !== 'fableWeekly' && [model.id, model.label].some((name) => plain(name) === plain(slot.name)));
  if (own.length) return own;
  if (PLANS[plan.provider] !== vendorOf(model)) return [];
  // 有按模型分的桶、又没有这个模型的，说不准它算在哪，不写。
  if (plan.windows.some((slot) => !COMMON.includes(slot.name) && slot.name !== 'fableWeekly')) return [];
  const fable = /fable/i.test(`${model.id} ${model.label}`);
  return plan.windows.filter((slot) => COMMON.includes(slot.name) || (fable && slot.name === 'fableWeekly'));
}

/** 剩百分之几：几个窗口里最紧的那个说了算。刚过重置、还没有新读数的不算数。 */
export function leftOf(windows) {
  const known = windows.filter((slot) => slot.used !== null).map((slot) => Math.round(100 - slot.used));
  return known.length ? Math.max(0, Math.min(...known)) : null;
}

// 天色：现在是哪一种，和由它算出来的整套设计变量。
// 每种天色只给几个种子数，颜色、字号、间距、动作快慢都从这里算，部件里不写死。
// 种子由皮肤给（见 docs/writing-parts.md），内核不认识任何一套具体的皮肤。
import { readable, toHex, toRgb } from './color.js';

export const SKIES = ['dawn', 'day', 'dusk', 'night'];

/** 没有皮肤时用的中性颜色：设置入口这类自带画法的部件，任何时候都看得清。 */
const PLAIN_SEED = { hue: 255, tint: 0.005, accent: { h: 240, c: 0.11 }, glow: 0.3 };
export const NEUTRAL = Object.fromEntries(SKIES.map((id) => [id, PLAIN_SEED]));

// 跟着钟点走时，每种天色从几点开始；交界前后各 20 分钟慢慢过渡。
const STARTS = [['dawn', 5], ['day', 8], ['dusk', 17], ['night', 19.5]];
const BLEND_HOURS = 1 / 3;

/** @returns {{ from, to, mix }} mix 为 0 时就是 from */
export function skyAt(date) {
  const hour = date.getHours() + date.getMinutes() / 60;
  let index = STARTS.length - 1;
  STARTS.forEach(([, start], i) => { if (hour >= start) index = i; });
  const from = STARTS[index][0];
  const next = STARTS[(index + 1) % STARTS.length];
  const toNext = (next[1] - hour + 24) % 24;
  if (toNext < BLEND_HOURS) return { from, to: next[0], mix: round(0.5 * (1 - toNext / BLEND_HOURS)) };
  const since = (hour - STARTS[index][1] + 24) % 24;
  if (since < BLEND_HOURS) {
    const previous = STARTS[(index + STARTS.length - 1) % STARTS.length][0];
    return { from: previous, to: from, mix: round(0.5 + 0.5 * (since / BLEND_HOURS)) };
  }
  return { from, to: from, mix: 0 };
}

const round = (x) => Math.round(x * 100) / 100;

/** 设置里选的天色 + Orca 现在是深是浅 → 该用哪种。深浅永远跟 Orca，我们的字才看得清。 */
export function resolveSky(setting, scheme, date) {
  if (setting === 'clock') return { ...skyAt(date), scheme };
  const id = setting === 'orca' ? (scheme === 'dark' ? 'night' : 'day') : setting;
  return { from: id, to: id, mix: 0, scheme };
}

function lerpHue(a, b, t) {
  const turn = ((((b - a) % 360) + 540) % 360) - 180;
  return (a + turn * t + 360) % 360;
}

function mixSeed(a, b, t) {
  if (!t || a === b) return a;
  const mix = (x, y) => x + (y - x) * t;
  return {
    hue: lerpHue(a.hue, b.hue, t),
    tint: mix(a.tint, b.tint),
    accent: { h: lerpHue(a.accent.h, b.accent.h, t), c: mix(a.accent.c, b.accent.c) },
    glow: mix(a.glow, b.glow),
  };
}

// 这些颜色有固定的意思，各种天色下都要一眼认得出，只跟着深浅调明暗。
const MEANING = {
  think: { h: 285, c: 0.1 }, write: { h: 235, c: 0.11 }, wait: { h: 75, c: 0.14 },
  done: { h: 155, c: 0.12 }, fail: { h: 25, c: 0.17 },
  ok: { h: 155, c: 0.1 }, warn: { h: 75, c: 0.13 }, full: { h: 25, c: 0.16 },
};

const MOTION = {
  lively: { quick: 140, calm: 280, slow: 640 },
  calm: { quick: 100, calm: 180, slow: 320 },
  still: { quick: 0, calm: 0, slow: 0 },
};

/**
 * @param seeds  皮肤给的四种天色 { dawn, day, dusk, night }
 * @param sky    resolveSky 的结果
 * @param ground Orca 对话区现在的底色（rgb 数组），有就连它一起保证对比度
 * @param vars   皮肤自己的变量：(sky, tokens) => ({ brass: '#b08d57', 'round-2': '2px' })，可以新加也可以改掉已有的
 */
export function computeTokens(seeds, sky, { motion = 'lively', ground = null, vars = null } = {}) {
  const seed = mixSeed(seeds[sky.from], seeds[sky.to], sky.mix);
  const dark = sky.scheme === 'dark';
  const face = (l, k = 1) => toRgb({ l, c: seed.tint * k, h: seed.hue });
  const surface = face(dark ? 0.2 : 0.99);
  const raised = face(dark ? 0.25 : 0.965);
  const grounds = [surface, raised, ...(ground ? [ground] : [])];
  const text = (l, least, k = 1) => toHex(readable({ l, c: seed.tint * k, h: seed.hue }, grounds, least, sky.scheme));
  const vivid = ({ h, c }, least = 4.5) => readable({ l: dark ? 0.76 : 0.52, c, h }, grounds, least, sky.scheme);

  const accent = vivid(seed.accent);
  const times = MOTION[motion] ?? MOTION.lively;
  const tokens = {
    surface: toHex(surface),
    raised: toHex(raised),
    line: toHex(face(dark ? 0.32 : 0.9)),
    'line-strong': toHex(face(dark ? 0.44 : 0.78, 1.2)),
    ink: text(dark ? 0.93 : 0.24, 7),
    'ink-2': text(dark ? 0.76 : 0.44, 4.5),
    'ink-3': text(dark ? 0.64 : 0.55, 4.5),
    accent: toHex(accent),
    'on-accent': toHex(readable({ l: dark ? 0.2 : 0.99, c: seed.tint, h: seed.hue }, [accent], 4.5, dark ? 'light' : 'dark')),
    glow: `rgb(${accent.join(' ')} / ${round(seed.glow * (dark ? 1 : 0.6))})`,
    ...Object.fromEntries(Object.entries(MEANING).map(([name, tone]) => [name, toHex(vivid(tone))])),
    font: 'inherit',
    'font-number': 'ui-monospace, "Cascadia Mono", "SF Mono", Menlo, Consolas, monospace',
    'text-1': '11px', 'text-2': '12px', 'text-3': '13px', 'text-4': '15px', 'text-5': '18px',
    'space-1': '2px', 'space-2': '4px', 'space-3': '8px', 'space-4': '12px', 'space-5': '16px', 'space-6': '24px',
    'round-1': '4px', 'round-2': '8px', 'round-3': '12px', 'round-full': '999px',
    shadow: dark ? '0 8px 24px rgb(0 0 0 / 0.45)' : '0 8px 24px rgb(20 24 40 / 0.14)',
    'time-quick': `${times.quick}ms`, 'time-calm': `${times.calm}ms`, 'time-slow': `${times.slow}ms`,
    ease: 'cubic-bezier(0.2, 0.7, 0.2, 1)',
  };
  tokens.idle = tokens['ink-3'];
  for (const [name, value] of Object.entries(vars?.(sky, { ...tokens }) ?? {})) {
    if (!/^[a-z][a-z0-9-]*$/.test(name) || typeof value !== 'string' || /[;{}]/.test(value)) throw new Error(`皮肤变量 ${name} 写得不对`);
    tokens[name] = value;
  }
  return tokens;
}

/** 哪几种天色的种子没给全。 */
export function checkSeeds(seeds) {
  const number = (x) => typeof x === 'number' && Number.isFinite(x);
  return SKIES.filter((id) => {
    const seed = seeds?.[id];
    return !(seed && [seed.hue, seed.tint, seed.glow, seed.accent?.h, seed.accent?.c].every(number));
  });
}

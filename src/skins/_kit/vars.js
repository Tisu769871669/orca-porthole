// 三套皮肤的颜色表长得一样，界面用的变量从这里统一推出来，各套再改掉自己不一样的。
import { alpha, blend } from './math.js';

/** @param p 颜色表里的一种天色 */
export function baseVars(p) {
  const over = (a) => blend(p.panel, p.tone, a);
  const dark = Boolean(p.dark);
  return {
    bg: p.bg, surface: p.panel, raised: over(dark ? 0.08 : 0.07), line: over(dark ? 0.15 : 0.13), 'line-strong': over(dark ? 0.32 : 0.3),
    ink: p.text, 'ink-2': p.text2, 'ink-3': p.text2, strong: p.strong, faint: p.faint, accent: p.accent, 'on-accent': dark ? p.bg : '#ffffff',
    caret: p.caret, wait: p.warn, warn: p.warn, 'on-warn': p.onwarn, full: p.hot ?? p.warn, hot: p.hot ?? p.warn, fail: p.fail, lamp: p.g.lamp,
    // 读数条直接写在画上，底下是水、金属或纸，字色单独给
    desk: p.desk ?? p.text2, 'desk-ink': p.text,
    field: alpha(p.tone, dark ? 0.1 : 0.09), hover: alpha(p.tone, 0.08), sel: alpha(p.tone, dark ? 0.13 : 0.12), rule: alpha(p.tone, dark ? 0.16 : 0.15), edge: alpha(p.tone, dark ? 0.2 : 0.18),
    'frame-1': dark ? '#596273' : '#b9bec8', 'frame-2': dark ? '#3b4353' : '#8b919d', 'frame-3': dark ? '#1f2531' : '#5d6370',
    'font-label': 'inherit', figure: '300 19px/1', 'figure-large': '300 44px/1.05',
  };
}

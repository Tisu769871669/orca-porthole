// 从每套皮肤的颜色表生成配套的 Orca 主题：node tools/orca-themes.mjs
// 深色取“深夜”，浅色取“白昼”，和我们画的是同一批颜色，侧栏、终端和海面、板、纸才接得上。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { contrast, parseRgb } from '../src/page/kernel/color.js';
import { alpha, blend } from '../src/skins/_kit/math.js';

const SKINS = fileURLToPath(new URL('../src/skins/', import.meta.url));
const pick = process.argv.slice(2);
const list = pick.length ? pick : ['qiming', 'ziwu', 'yuanshan'];

function app(base, p, c) {
  const over = (a) => blend(p.bg, p.tone, a);
  const dark = base === 'dark';
  const edge = c.edge ?? over(dark ? 0.1 : 0.12);
  const code = (scope, foreground, fontStyle) => ({ scope, settings: { foreground, ...(fontStyle ? { fontStyle } : {}) } });
  return {
    schemaVersion: 1, base,
    tokens: {
      '--background': p.bg, '--foreground': p.text, '--editor-surface': p.bg, '--card': p.bg, '--card-foreground': p.text,
      '--popover': p.panel, '--popover-foreground': p.text, '--primary': p.accent, '--primary-foreground': dark ? p.bg : '#ffffff',
      '--secondary': over(dark ? 0.12 : 0.1), '--secondary-foreground': p.text, '--muted': over(dark ? 0.09 : 0.07), '--muted-foreground': c.muted ?? p.text2,
      '--accent': over(dark ? 0.13 : 0.11), '--accent-foreground': p.strong, '--border': edge, '--floating-border': over(dark ? 0.2 : 0.2), '--menu-separator': over(dark ? 0.12 : 0.12), '--input': over(dark ? 0.18 : 0.2), '--ring': p.accent,
      '--sidebar': p.bg, '--sidebar-foreground': p.text, '--sidebar-accent': over(dark ? 0.11 : 0.1), '--sidebar-accent-foreground': p.strong, '--sidebar-border': edge,
      '--worktree-sidebar': p.bg, '--worktree-sidebar-foreground': p.text, '--worktree-sidebar-accent': over(dark ? 0.08 : 0.07), '--worktree-sidebar-accent-foreground': p.strong, '--worktree-sidebar-border': edge,
      '--worktree-sidebar-section-divider': over(dark ? 0.1 : 0.12), '--worktree-sidebar-active': alpha(p.tone, dark ? 0.12 : 0.11), '--worktree-sidebar-active-border': c.current ?? over(dark ? 0.12 : 0.11),
      '--tab-bar': p.bg, '--tab-active': over(dark ? 0.13 : 0.11), '--tab-active-foreground': p.text, '--tab-inactive-foreground': p.text2, '--split-divider': edge, '--split-divider-hover': p.accent,
      '--chat-user-message': c.bubble, '--chat-bold-foreground': p.strong, '--chat-muted-foreground': p.text2, '--chat-inline-code': alpha(p.tone, dark ? 0.12 : 0.1), '--chat-code-block': alpha(p.tone, dark ? 0.08 : 0.07),
      '--text-link': c.link ?? p.accent, '--editor-selection': alpha(p.accent, 0.26),
      '--git-decoration-added': c.green, '--git-decoration-modified': c.yellow, '--git-decoration-deleted': c.red, '--git-decoration-renamed': c.blue, '--git-decoration-untracked': c.green, '--git-decoration-copied': c.cyan, '--git-decoration-ignored': p.faint,
      '--diff-added': c.green, '--diff-removed': c.red, '--chart-1': p.accent, '--chart-2': c.green, '--chart-3': c.yellow, '--chart-4': c.magenta, '--chart-5': c.red,
    },
    tokenColors: [
      code('comment', p.text2, 'italic'), code(['keyword', 'storage', 'keyword.operator.new'], c.word), code(['string', 'constant.numeric', 'constant.language'], c.text),
      code(['entity.name.function', 'support.function', 'entity.name.type', 'support.type'], c.name, c.bold), code(['variable', 'punctuation', 'keyword.operator'], c.plain),
      code('markup.heading', p.strong, 'bold'), code(['markup.underline.link', 'entity.name.tag'], c.link ?? p.accent), code('invalid', c.red),
    ],
  };
}

const terminal = (mode, p, c) => ({
  schemaVersion: 1, mode,
  terminal: {
    background: p.bg, foreground: p.text, cursor: p.caret, cursorAccent: p.bg, selectionBackground: blend(p.bg, p.accent, mode === 'dark' ? 0.32 : 0.24),
    black: mode === 'dark' ? blend(p.bg, p.tone, 0.18) : p.text, red: c.red, green: c.green, yellow: c.yellow, blue: c.blue, magenta: c.magenta, cyan: c.cyan, white: mode === 'dark' ? p.text : blend(p.bg, p.tone, 0.22),
    brightBlack: p.text2, brightRed: c.bright?.red ?? c.red, brightGreen: c.bright?.green ?? c.green, brightYellow: c.bright?.yellow ?? c.yellow, brightBlue: c.bright?.blue ?? c.blue, brightMagenta: c.bright?.magenta ?? c.magenta, brightCyan: c.bright?.cyan ?? c.cyan, brightWhite: mode === 'dark' ? p.strong : p.bg,
  },
});

let wrong = 0;
for (const id of list) {
  const { TABLE, ORCA } = await import(`../src/skins/${id}/lib/palette.js`);
  fs.mkdirSync(path.join(SKINS, id, 'orca'), { recursive: true });
  for (const [base, sky] of [['dark', 'night'], ['light', 'day']]) {
    const p = TABLE[base][sky];
    const c = ORCA[base];
    for (const [name, ink, ground, least] of [['正文', p.text, p.bg, 4.5], ['次要', c.muted ?? p.text2, p.bg, 4.5], ['按钮', base === 'dark' ? p.bg : '#ffffff', p.accent, 4.5], ...['red', 'green', 'yellow', 'blue', 'magenta', 'cyan', 'word', 'name', 'text', 'plain'].map((key) => [key, c[key], p.bg, 4.5])]) {
      const got = contrast(parseRgb(ink), parseRgb(ground));
      if (got < least) { wrong += 1; console.log(`${id} ${base} ${name} ${ink} 只有 ${got.toFixed(2)}`); }
    }
    for (const [kind, body] of [['app', app(base, p, c)], ['terminal', terminal(base, p, c)]]) fs.writeFileSync(path.join(SKINS, id, 'orca', `${kind}-${base}.json`), `${JSON.stringify(body, null, 1)}\n`);
  }
  console.log(`${id}：四个文件写好了`);
}
process.exitCode = wrong ? 1 : 0;

// 量三套皮肤的文字对比度：node tools/check-skins.mjs。界面文字对自己的底色，不低于 4.5:1。
import { computeTokens } from '../src/page/kernel/sky.js';
import { contrast, parseRgb } from '../src/page/kernel/color.js';

let wrong = 0;
let least = 99;
for (const id of ['qiming', 'ziwu', 'yuanshan']) {
  const { default: skin } = await import(`../src/skins/${id}/skin.js`);
  const { palette } = await import(`../src/skins/${id}/lib/palette.js`);
  for (const scheme of ['dark', 'light']) for (const sky of ['dawn', 'day', 'dusk', 'night']) {
    const look = { from: sky, to: sky, mix: 0, scheme };
    const t = computeTokens(skin.skies, look, { vars: skin.vars });
    const p = palette(look);
    const pairs = [
      ...['ink', 'ink-2', 'strong', 'accent', 'hot', 'fail'].map((name) => [name, t[name], '面板', t.surface]),
      ...['ink', 'ink-2', 'desk', 'desk-ink', 'hot', 'accent'].map((name) => [name, t[name], '底', t.bg]),
      ...(id === 'qiming' ? [['desk', t.desk, '海', p.g.deep], ['desk-ink', t['desk-ink'], '海', p.g.deep]] : [] /* 海平线底下那几十像素掺着天光，需另从实际截图测量对比度 */),
      ...(id === 'ziwu' ? ['desk', 'desk-ink', 'hot'].flatMap((name) => [[name, t[name], '板', p.g.plate], [name, t[name], '板下沿', p.g.plate2]]) : []),
      ...(id === 'yuanshan' ? [['low', t.low, '面板', t.surface], ['low', t.low, '纸', t.bg]] : []),
    ];
    for (const [name, ink, where, ground] of pairs) {
      const got = contrast(parseRgb(ink), parseRgb(ground));
      least = Math.min(least, got);
      if (got < 4.5) { wrong += 1; console.log(`${id} ${scheme} ${sky}：${name} ${ink} 在${where} ${ground} 上只有 ${got.toFixed(2)}`); }
    }
  }
}
console.log(wrong ? `${wrong} 处不够` : `都够，最低 ${least.toFixed(2)}`);
process.exitCode = wrong ? 1 : 0;

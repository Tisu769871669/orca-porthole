// 子午的入口和设置。选中的那一项下面有一枚小三角，和尺子上的游标是同一枚。
import { settings } from '../../_kit/settings.js';
import { FONTS } from '../lib/fonts.js';

export default settings({
  fonts: FONTS,
  inside: '<path d="M0 0h20v20H0z" fill="var(--plate)"/><path d="M10 3.600L12.300 10H7.700z" fill="var(--hand)"/><path d="M10 16.400L12.300 10H7.700z" fill="var(--brass)"/>',
  css: `
    .seg button { border-radius: 0; } .seg button[aria-pressed=true] { background: none; }
    .seg button::after { content: ''; position: absolute; left: 50%; bottom: 1px; width: 1px; height: 4px; background: var(--faint); }
    .seg button[aria-pressed=true]::after { width: 0; height: 0; margin-left: -4px; background: none; border: 4px solid transparent; border-bottom: 6px solid var(--accent); bottom: 0; }
    .seg.many button::after { content: none; }
    .flip i { border-radius: 2px; background: none; box-shadow: inset 0 0 0 1px var(--edge); }
    .flip i::after { border-radius: 1px; width: 13px; background: var(--faint); }
    .flip[aria-pressed=true] i { background: none; } .flip[aria-pressed=true] i::after { background: var(--accent); transform: translateX(17px); }
  `,
});

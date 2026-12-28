// 远山的入口和设置。开关是一方印：开着是实的“开”，关着是空心的“关”，字和发送键上的“行”同一种刻法。选中的字用笔圈起来。
import { settings } from '../../_kit/settings.js';
import { FONTS } from '../lib/fonts.js';
import { RING } from '../lib/ring.js';
import { sealSvg } from '../lib/seal.js';

export default settings({
  fonts: FONTS,
  inside: '<path d="M0 0h20v20H0z" fill="var(--badge-paper)"/><path d="M0 16c3-1 4-9 6-9s2.500 4.500 4 4.500 2-1.700 3.500-1.700S17 14 20 15v5H0z" fill="var(--badge-hill)" opacity=".85"/><path d="M12.200 5h3v3h-3z" fill="var(--seal)"/>',
  css: `
    .entry { font: 16px/1 var(--font-label); } h2 { font-size: 20px; }
    .row > label, .seg button { font-size: 15px; } .row small { font-size: 13px; } .ports span, .skies button { font-size: 15.5px; }
    .seg button[aria-pressed=true] { background: none; }
    .seg button[aria-pressed=true]::before { content: ''; position: absolute; inset: 0 -1px; background: var(--ink); mask: ${RING} center / 100% 100% no-repeat; opacity: 0.9; pointer-events: none; }
    .seg.many { gap: 6px; } .seg.many button { padding: 0 7px; }
    .flip { width: 32px; height: 32px; } .flip svg { display: block; }
    .flip[aria-pressed=false] { opacity: 0.6; }
  `,
  flip(ctx, on) { const seal = ctx.el('div'); seal.innerHTML = sealSvg(on ? 'on' : 'off', { solid: on, size: 32 }); return [seal.firstChild]; },
});

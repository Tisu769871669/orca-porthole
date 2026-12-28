// 启明的读数。上下文的数字坐在水面上，挨着验潮杆，跟着海面升降。
import { gauges } from '../../_kit/gauges.js';
import { FONTS } from '../lib/fonts.js';
import { seaPlace } from '../lib/sea.js';

export default gauges({
  fonts: FONTS,
  css: `
    .afloat { height: 26px; padding: 0 6px; display: flex; align-items: baseline; gap: 4px; font-size: 12.5px; color: color-mix(in srgb, var(--ink) 78%, var(--ink-2)); }
    .afloat b { font-size: 21px; line-height: 26px; color: var(--ink); }
    .afloat em { font-size: 12px; color: inherit; }
    .afloat.slide { transition: top 1s cubic-bezier(0.16, 1, 0.3, 1); }
    .afloat:hover { background: var(--hover); }
  `,
  afloat(place, level) { const sea = seaPlace(place, (level ?? 0) / 100); return { left: sea.left - 6, top: sea.line - 28 }; },
});

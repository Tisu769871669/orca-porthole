// 启明的入口和设置。圆窗里是海平线和那颗星；开关打开时像点着一盏小灯。
import { settings } from '../../_kit/settings.js';
import { FONTS } from '../lib/fonts.js';

export default settings({
  fonts: FONTS,
  inside: `<path d="M0 0h20v11.5H0z" fill="var(--badge-sky)"/><path d="M0 11.5h20V20H0z" fill="var(--badge-sea)"/><path d="M0 11.5h20" stroke="var(--rim)" stroke-width=".9"/><path d="M12 5.5c.3 3.8 1.2 5.4 4 6-2.8.6-3.7 2.2-4 6-.3-3.8-1.2-5.4-4-6 2.8-.6 3.7-2.2 4-6z" fill="var(--star)"/>`,
  css: '.flip[aria-pressed=true] i::after { background: var(--caret); box-shadow: 0 0 10px var(--caret); }',
});

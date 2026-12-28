// 远山的读数，数字用 Cormorant。
import { gauges } from '../../_kit/gauges.js';
import { FONTS } from '../lib/fonts.js';

export default gauges({ fonts: FONTS, css: '.low, .low b, .low em { color: var(--low) !important; }' });

// 远山：一张纸，左下角一座近山，往右越来越淡，落到一方印上，其余都空着。
import { palette, varsOf } from './lib/palette.js';

export default {
  skies: {
    dawn: { hue: 255, tint: 0.04, accent: { h: 85, c: 0.1 }, glow: 0.4 },
    day: { hue: 95, tint: 0.01, accent: { h: 225, c: 0.06 }, glow: 0.3 },
    dusk: { hue: 85, tint: 0.035, accent: { h: 90, c: 0.06 }, glow: 0.35 },
    night: { hue: 90, tint: 0.004, accent: { h: 220, c: 0.02 }, glow: 0.3 },
  },
  vars: (sky) => varsOf(palette(sky)),
};

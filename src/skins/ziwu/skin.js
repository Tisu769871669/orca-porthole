// 子午：观星台。一张星图纸，加一块车削过的金属板；发送键是一只罗盘，能发送时针转到正北。
import { palette, varsOf } from './lib/palette.js';

export default {
  skies: {
    dawn: { hue: 200, tint: 0.012, accent: { h: 45, c: 0.08 }, glow: 0.4 },
    day: { hue: 90, tint: 0.012, accent: { h: 265, c: 0.12 }, glow: 0.35 },
    dusk: { hue: 80, tint: 0.02, accent: { h: 190, c: 0.07 }, glow: 0.4 },
    night: { hue: 270, tint: 0.018, accent: { h: 80, c: 0.1 }, glow: 0.4 },
  },
  vars: (sky) => varsOf(palette(sky)),
};

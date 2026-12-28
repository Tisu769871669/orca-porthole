// 启明：海上黎明。整个对话区是一片海，海平线上面是对话，下面是打字的地方。
import { palette, varsOf } from './lib/palette.js';

export default {
  // 内核先拿种子算一遍通用的变量，vars 再换成这套自己的颜色。
  skies: {
    dawn: { hue: 300, tint: 0.02, accent: { h: 300, c: 0.08 }, glow: 0.5 },
    day: { hue: 235, tint: 0.012, accent: { h: 220, c: 0.09 }, glow: 0.4 },
    dusk: { hue: 20, tint: 0.014, accent: { h: 320, c: 0.09 }, glow: 0.5 },
    night: { hue: 265, tint: 0.02, accent: { h: 215, c: 0.09 }, glow: 0.45 },
  },
  vars: (sky) => varsOf(palette(sky)),
};

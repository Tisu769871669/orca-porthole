// 朴素的占位皮肤：四种天色都是近乎中性的深色和浅色，画法只求看得清每个字段，测试也用它。
// 正式的三套皮肤做好以后就可以删掉这个目录。
export default {
  // hue 底色偏什么色相 · tint 偏多少 · accent 强调色 · glow 光有多亮（0–1）
  skies: {
    dawn: { hue: 40, tint: 0.008, accent: { h: 45, c: 0.1 }, glow: 0.35 },
    day: { hue: 250, tint: 0.004, accent: { h: 250, c: 0.12 }, glow: 0.3 },
    dusk: { hue: 330, tint: 0.01, accent: { h: 20, c: 0.11 }, glow: 0.35 },
    night: { hue: 260, tint: 0.006, accent: { h: 230, c: 0.1 }, glow: 0.4 },
  },
};

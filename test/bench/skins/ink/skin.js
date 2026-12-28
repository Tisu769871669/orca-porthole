// 测试皮肤二：画布。vars 演示皮肤怎么加自己的变量。
const seed = (hue, h) => ({ hue, tint: 0.01, accent: { h, c: 0.12 }, glow: 0.4 });
export default {
  skies: { dawn: seed(240, 300), day: seed(230, 250), dusk: seed(280, 320), night: seed(250, 200) },
  vars: (sky) => ({ seal: sky.scheme === 'dark' ? '#e0533d' : '#b3321f', 'round-2': '2px' }),
};

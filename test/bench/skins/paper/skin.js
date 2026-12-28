// 测试皮肤一：普通元素加样式。
const seed = (hue, h) => ({ hue, tint: 0.01, accent: { h, c: 0.12 }, glow: 0.4 });
export default { skies: { dawn: seed(40, 40), day: seed(80, 60), dusk: seed(30, 20), night: seed(60, 80) } };

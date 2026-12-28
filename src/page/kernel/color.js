// 颜色换算：OKLCH ⇄ sRGB，和 WCAG 对比度。

const clamp = (x) => Math.min(1, Math.max(0, x));
const toGamma = (x) => (x <= 0.0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - 0.055);
const toLinear = (x) => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4);

function linearFrom({ l, c, h }) {
  const a = c * Math.cos((h * Math.PI) / 180);
  const b = c * Math.sin((h * Math.PI) / 180);
  const L = (l + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const M = (l - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const S = (l - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    4.0767416621 * L - 3.3077115913 * M + 0.2309699292 * S,
    -1.2684380046 * L + 2.6097574011 * M - 0.3413193965 * S,
    -0.0041960863 * L - 0.7034186147 * M + 1.707614701 * S,
  ];
}

/** 屏幕显示不出来的颜色，降低鲜艳度直到显示得出来，明暗和色相不变。 */
export function toRgb(color) {
  let { c } = color;
  let rgb = linearFrom(color);
  while (c > 0 && rgb.some((x) => x < -0.0005 || x > 1.0005)) {
    c = Math.max(0, c - 0.004);
    rgb = linearFrom({ ...color, c });
  }
  return rgb.map((x) => Math.round(toGamma(clamp(x)) * 255));
}

export const toHex = (rgb) => `#${rgb.map((x) => x.toString(16).padStart(2, '0')).join('')}`;

export function parseRgb(text) {
  const hex = /^#([0-9a-f]{6})$/i.exec(text ?? '');
  if (hex) return [0, 2, 4].map((i) => Number.parseInt(hex[1].slice(i, i + 2), 16));
  // 新版 Chromium 把混出来的颜色写成 color(srgb 0.08 0.08 0.08)。
  const wide = /^color\(srgb\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)(?:\s*\/\s*([\d.]+))?\)$/.exec(text ?? '');
  if (wide) return wide[4] !== undefined && Number(wide[4]) < 0.99 ? null : wide.slice(1, 4).map((x) => Math.round(Number(x) * 255));
  const rgb = /^rgba?\(\s*([\d.]+)[ ,]+([\d.]+)[ ,]+([\d.]+)(?:\s*[,/]\s*([\d.]+))?/.exec(text ?? '');
  if (!rgb || (rgb[4] !== undefined && Number(rgb[4]) < 0.99)) return null;
  return rgb.slice(1, 4).map((x) => Math.round(Number(x)));
}

function luminance(rgb) {
  const [r, g, b] = rgb.map((x) => toLinear(x / 255));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrast(a, b) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/** 往亮或往暗推，直到在每个底色上都够清楚。 */
export function readable(color, grounds, least, scheme) {
  const step = scheme === 'dark' ? 0.01 : -0.01;
  let { l } = color;
  let rgb = toRgb(color);
  while (l > 0 && l < 1 && grounds.some((ground) => contrast(rgb, ground) < least)) {
    l = Math.min(1, Math.max(0, l + step));
    rgb = toRgb({ ...color, l });
  }
  return rgb;
}

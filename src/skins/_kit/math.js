// 画法里到处要用的几样小算术和颜色。
export const TAU = Math.PI * 2;
export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const mix = (a, b, t) => a + (b - a) * t;
export const ss = (a, b, x) => { const u = clamp((x - a) / (b - a)); return u * u * (3 - 2 * u); };

/** '#rrggbb' → [0..1, 0..1, 0..1]，给着色器。 */
export const rgb = (hex) => { const n = Number.parseInt(hex.slice(1), 16); return [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]; };
const hexOf = (c) => `#${c.map((v) => Math.round(clamp(v) * 255).toString(16).padStart(2, '0')).join('')}`;
export const alpha = (hex, a) => `rgb(${rgb(hex).map((v) => Math.round(v * 255)).join(' ')} / ${Math.round(a * 1000) / 1000})`;
export const blend = (a, b, t) => { const [x, y] = [rgb(a), rgb(b)]; return hexOf(x.map((v, i) => mix(v, y[i], t))); };

/** 两张颜色表按比例掺起来，跟着钟点走的交界那几分钟用。 */
export function mixPalette(a, b, t) {
  if (!t || a === b) return a;
  const out = {};
  for (const key of Object.keys(a)) {
    const [x, y] = [a[key], b[key]];
    out[key] = typeof x === 'string' && x[0] === '#' ? blend(x, y, t) : typeof x === 'number' ? mix(x, y, t) : x && typeof x === 'object' ? mixPalette(x, y, t) : x;
  }
  return out;
}

/** @param table { dark: { dawn, day, dusk, night }, light: {…} } */
export const pickPalette = (table, { from, to, mix: t, scheme }) => mixPalette(table[scheme][from], table[scheme][to], t);

// 印：能发送是实的“行”，停止是“止”，等你是空心的“候”，做完盖一个“成”，出错是空心的“误”。边缘和笔画都有刀痕。
import { GLYPHS } from './glyphs.js';

/** 滤镜的编号只在自己那一块 Shadow DOM 里有效，每处用都带一份。小的印刻得浅一些，字才认得清。 */
const carve = (small) => `<filter id="carve" x="-10%" y="-10%" width="120%" height="120%"><feTurbulence type="fractalNoise" baseFrequency=".11" numOctaves="3" seed="11" result="n"/><feDisplacementMap in="SourceGraphic" in2="n" scale="${small ? 1.7 : 2.6}" result="d"/><feTurbulence type="fractalNoise" baseFrequency=".55" numOctaves="2" seed="3"/><feColorMatrix values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -9 ${small ? 6.9 : 6.1}" result="h"/><feComposite in="d" in2="h" operator="in"/></filter>`;

/**
 * 46×46 的一方印。字按笔画的外框居中，不靠字体的基线。
 * @param round 圆印：做完用，不读字也和方的“行”分得开
 * @param solid 实的：满底印泥，字是露出来的纸；不然是红边红字
 */
export function sealSvg(name, { solid = true, size = 46, round = false } = {}) {
  const ink = solid ? 'var(--seal-text)' : 'var(--seal)';
  const k = round ? 0.27 : 0.31;
  return `<svg viewBox="0 0 46 46" width="${size}" height="${size}" aria-hidden="true"><defs>${carve(size < 40)}</defs><g filter="url(#carve)">
    <path d="${round ? 'M23 1.500C36 1.300 44.800 11 44.500 23.500 44.200 36 35 44.700 22.500 44.500 10 44.300 1.300 35 1.500 22.500 1.700 10 11 1.700 23 1.500z' : 'M4 5.5C9 3.5 36 3 41.5 4.5 43 10 43 36 41.5 41.5 36 43 9 43 4.5 41.5 3 36 2.8 10 4 5.5z'}" fill="${solid ? 'var(--seal)' : 'none'}" stroke="var(--seal)" stroke-width="${solid ? 0 : 2}"/>
    <path transform="translate(23 23) scale(${k})" d="${GLYPHS[name]}" fill="${ink}" stroke="${ink}" stroke-width="${1.3 / k}" stroke-linejoin="round"/></g></svg>`;
}

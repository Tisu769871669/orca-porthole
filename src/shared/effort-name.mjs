// 常见的推理强度按界面语言显示；未列出的新档位沿用 Orca 的叫法。
const LEVELS = {
  none: ['无', 'None'], off: ['关闭', 'Off'], fast: ['快速', 'Fast'], minimal: ['最小', 'Minimal'], low: ['低', 'Low'], medium: ['中', 'Medium'], high: ['高', 'High'],
  xhigh: ['极高', 'Extra high'], max: ['最大', 'Max'], ultra: ['极致', 'Ultra'], ultracode: ['Ultracode', 'Ultracode'], persistent: ['持续', 'Persistent'], standard: ['标准', 'Standard'], default: ['默认', 'Default'],
};
export const effortName = ({ value, label }, t) => (Object.hasOwn(LEVELS, value) ? t(...LEVELS[value]) : label);

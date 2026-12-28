// 启明的颜色。天色四种、深浅各一版，全在这一张表里；界面用的变量和海面用的颜色都从这取。
// g 是画面：top 高处的天 · hor 海平线上的天 · glow 星周围的暖光 · far 离星远的那头 · near/deep 近处和深处的水 · lit 星光 · under 水下的光 · rim 海平线
import { alpha, pickPalette } from '../../_kit/math.js';
import { baseVars } from '../../_kit/vars.js';

const DARK = {
  night: { dark: 1, bg: '#070b15', text: '#dfe5ee', strong: '#ffffff', text2: '#8d9ab0', faint: '#4e5a70', tone: '#96b4dc', accent: '#7fd0e2', caret: '#ffd58f', warn: '#ffb454', onwarn: '#2a1800', hot: '#ffb454', fail: '#ff8a7a', panel: '#0d1424', star: '#ffdca0', desk: '#93a0b6',
    g: { top: '#070b15', hor: '#15304a', glow: '#d9a066', far: '#5a63b8', near: '#0a1424', deep: '#070d1a', lit: '#ffdca0', under: '#4fd0e0', rim: '#8fdcea', lamp: '#ffb454' } },
  dawn: { dark: 1, bg: '#111629', text: '#e9e6ec', strong: '#ffffff', text2: '#a09db4', faint: '#5d5b75', tone: '#d2bedc', accent: '#b9a3dc', caret: '#ffd9a6', warn: '#ffc061', onwarn: '#2c1700', hot: '#ffd696', fail: '#ff8f86', panel: '#1a1e36', star: '#ffd2a0', desk: '#aeabc0',
    g: { top: '#111629', hor: '#6a4a6e', glow: '#ff9a62', far: '#a85f8e', near: '#1c2140', deep: '#12172c', lit: '#ffd2a0', under: '#ff9f8a', rim: '#ffc39a', lamp: '#ffc061' } },
  day: { dark: 1, bg: '#08151d', text: '#dfeaee', strong: '#ffffff', text2: '#8ea6b1', faint: '#4a6370', tone: '#8fc3d6', accent: '#74cfdc', caret: '#ffe0a0', warn: '#ffbc5e', onwarn: '#2a1a00', hot: '#ffc873', fail: '#ff8d7c', panel: '#0f2029', star: '#fff0c4', desk: '#9ab1bb',
    g: { top: '#08151d', hor: '#1f5668', glow: '#e6cf95', far: '#3f7fae', near: '#0c2630', deep: '#081720', lit: '#fff0c4', under: '#5fe0d8', rim: '#a5e8ea', lamp: '#ffbc5e' } },
  dusk: { dark: 1, bg: '#160e19', text: '#ece4e8', strong: '#ffffff', text2: '#ab9ba8', faint: '#675566', tone: '#dcb4c8', accent: '#d99ac4', caret: '#ffcf9c', warn: '#ffb65c', onwarn: '#2c1500', hot: '#ffcb8c', fail: '#ff8b85', panel: '#211626', star: '#ffc890', desk: '#b5a5b1',
    g: { top: '#160e19', hor: '#5c2c42', glow: '#ff7f4c', far: '#6b4aa2', near: '#241630', deep: '#170f1f', lit: '#ffc890', under: '#f06a86', rim: '#ffb193', lamp: '#ffb65c' } },
};
const LIGHT = {
  day: { dark: 0, bg: '#eef5f9', text: '#1c2c3a', strong: '#0a1721', text2: '#445767', faint: '#a3b5c2', tone: '#326487', accent: '#0a7694', caret: '#c97800', warn: '#a85a00', onwarn: '#ffffff', hot: '#8a4600', fail: '#b83a28', panel: '#fafdfe', star: '#e08a12', desk: '#34505f',
    g: { top: '#eef5f9', hor: '#bfdeec', glow: '#fff1cf', far: '#9fb0ee', near: '#74bccf', deep: '#c6e5ec', lit: '#ffffff', under: '#0fa7ba', rim: '#ffffff', lamp: '#ff9a1f' } },
  dusk: { dark: 0, bg: '#f8efe9', text: '#38292f', strong: '#20131a', text2: '#75606a', faint: '#c3adb0', tone: '#8c505a', accent: '#7b4f8c', caret: '#c4512e', warn: '#ad4a00', onwarn: '#ffffff', hot: '#742300', fail: '#b5302f', panel: '#fdf7f2', star: '#e0662e', desk: '#5f4a54',
    g: { top: '#f8efe9', hor: '#f6c3a4', glow: '#ffa566', far: '#b58ace', near: '#d5a6ab', deep: '#efd9d4', lit: '#fff3dc', under: '#d9486a', rim: '#fff3e0', lamp: '#ff8a1f' } },
  dawn: { dark: 0, bg: '#f5f1f6', text: '#2f2a3a', strong: '#191425', text2: '#696178', faint: '#b8afc4', tone: '#6e5a96', accent: '#6d53a6', caret: '#c4622a', warn: '#a85200', onwarn: '#ffffff', hot: '#7c3400', fail: '#b43546', panel: '#fcf9fd', star: '#dd7426', desk: '#4f4760',
    g: { top: '#f5f1f6', hor: '#f4cfc4', glow: '#ffd09a', far: '#b3a0e2', near: '#b9aed2', deep: '#e6dfee', lit: '#fff6e2', under: '#b0579e', rim: '#fff4ea', lamp: '#ff9326' } },
  night: { dark: 0, bg: '#eceff7', text: '#232a3e', strong: '#0e1426', text2: '#5b6580', faint: '#abb4cc', tone: '#46588e', accent: '#3a5fb4', caret: '#b86a00', warn: '#a05600', onwarn: '#ffffff', hot: '#7e4200', fail: '#b03442', panel: '#f8f9fd', star: '#d88a12', desk: '#414c69',
    g: { top: '#eceff7', hor: '#c2cde9', glow: '#ffedc2', far: '#8f97dc', near: '#97aad4', deep: '#d5ddef', lit: '#fffdf2', under: '#3f7fd0', rim: '#ffffff', lamp: '#f99a22' } },
};

export const TABLE = { dark: DARK, light: LIGHT };
export const palette = (sky) => pickPalette(TABLE, sky);

/** 界面用的变量。文字在各自底色上的对比度用 node tools/check-skins.mjs 查。 */
export const varsOf = (p) => ({
  ...baseVars(p), star: p.star, rim: p.g.rim, 'badge-sky': p.g.hor, 'badge-sea': p.g.near,
  'star-cold': p.dark ? '#ffffff' : p.accent, 'star-halo': p.dark ? 'rgb(169 216 255 / 0.36)' : 'rgb(90 160 220 / 0.2)', 'star-line': alpha(p.dark ? '#ffffff' : p.accent, p.dark ? 0.26 : 0.34),
  'font-number': '"Suite Jost", "Segoe UI Light", "Segoe UI", system-ui, sans-serif',
  'round-1': '6px', 'round-2': '9px', 'round-3': '12px', 'pop-round': '18px', 'pop-shadow': `0 0 0 1px ${alpha(p.tone, p.dark ? 0.2 : 0.18)}, 0 24px 60px -18px rgb(0 0 0 / 0.55)`,
});

/** 配套的 Orca 主题还要几样：对话气泡、代码颜色、终端的彩色。tools/orca-themes.mjs 拿它生成 orca/ 里的文件。 */
export const ORCA = {
  dark: { bubble: 'rgb(140 175 225 / 0.12)', edge: 'rgb(150 180 220 / 0.05)', current: '#141c2e', word: '#a7b4ff', name: '#84d3e4', text: '#eec38d', plain: '#cfd8e6',
    red: '#ff8a7a', green: '#8fd6a8', yellow: '#eec38d', blue: '#8fb4ff', magenta: '#c3a8ff', cyan: '#7fd0e2',
    bright: { red: '#ffab9e', green: '#b0e6c2', yellow: '#ffd9a6', blue: '#b3ccff', magenta: '#d9c6ff', cyan: '#a9e6f2' } },
  // 海从侧栏底下穿过去，浅色里次要的字压深一档
  light: { bubble: '#ffffff', edge: 'rgb(50 100 135 / 0.07)', current: '#d5e1ea', muted: '#34505f', word: '#5343b0', name: '#05688a', text: '#8c4a08', plain: '#263746',
    red: '#b83a28', green: '#22703f', yellow: '#8a5a00', blue: '#2a5fc0', magenta: '#7a3fb0', cyan: '#05688a' },
};

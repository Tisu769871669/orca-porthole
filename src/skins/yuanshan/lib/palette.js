// 远山的颜色。g 是画面：ink 墨 · light 月光和雾 · rim 深色纸上勾山的亮边 · seal 印泥 · sealText 印上露出的纸 · gold 用不用金线（磁青纸上是金）
import { alpha, pickPalette } from '../../_kit/math.js';
import { baseVars } from '../../_kit/vars.js';

const DARK = {
  night: { dark: 1, bg: '#17181a', text: '#dddad2', strong: '#fbf9f2', text2: '#b2afa6', faint: '#56544f', tone: '#ded8c8', accent: '#b9c6cb', caret: '#e2604c', warn: '#ee7462', onwarn: '#1c0805', low: '#d9a95a', fail: '#ee7462', panel: '#242629',
    g: { ink: '#050506', light: '#c8ccce', rim: '#e6e6e0', seal: '#cf4634', sealText: '#1b1412', lamp: '#e2604c', gold: 0 } },
  dawn: { dark: 1, bg: '#14233a', text: '#e8dfca', strong: '#fff6e0', text2: '#a7a596', faint: '#5a6473', tone: '#dcba78', accent: '#dcb76f', caret: '#f0cd86', warn: '#f3816d', onwarn: '#1c0805', low: '#e6bb66', fail: '#f3816d', panel: '#1c2f4e', text2panel: '#b4b2a3',
    g: { ink: '#091426', light: '#dcb76f', rim: '#f2cf88', seal: '#d9523e', sealText: '#14233a', lamp: '#f0705a', gold: 1 } },
  day: { dark: 1, bg: '#182022', text: '#dbe2df', strong: '#f6fbf8', text2: '#a6b0ad', faint: '#4f5b5b', tone: '#c6d8d2', accent: '#a9cbc4', caret: '#e8705c', warn: '#ee7866', onwarn: '#1c0805', low: '#d8b062', fail: '#ee7866', panel: '#232d30',
    g: { ink: '#050809', light: '#c2d4d0', rim: '#deebe6', seal: '#cc4a38', sealText: '#141a1b', lamp: '#e2604c', gold: 0 } },
  dusk: { dark: 1, bg: '#211917', text: '#e7dbd0', strong: '#fff5ea', text2: '#b8a89c', faint: '#64544d', tone: '#e2c4ae', accent: '#dcab8c', caret: '#ee7a5c', warn: '#f28068', onwarn: '#1c0805', low: '#e2ae5e', fail: '#f28068', panel: '#2e2421',
    g: { ink: '#0b0605', light: '#d8b8a2', rim: '#f0d9c4', seal: '#d14d36', sealText: '#1d1210', lamp: '#e8684c', gold: 0 } },
};
const LIGHT = {
  day: { dark: 0, bg: '#f7f4ec', text: '#26241f', strong: '#0f0e0c', text2: '#67635a', faint: '#b5b0a4', tone: '#28241c', accent: '#2f5f73', caret: '#b8321f', warn: '#b8321f', onwarn: '#fff8ee', low: '#855410', fail: '#b8321f', panel: '#fbf9f2', desk: '#4c483f',
    g: { ink: '#1c1d20', light: '#ffffff', rim: '#1c1d20', seal: '#bb3524', sealText: '#f7f4ec', lamp: '#b8321f', gold: 0 } },
  dusk: { dark: 0, bg: '#e8dabb', text: '#2e2519', strong: '#17110a', text2: '#6a5a42', faint: '#b5a27c', tone: '#463012', accent: '#5a4a1c', caret: '#a02a1a', warn: '#a02a1a', onwarn: '#fff4e0', low: '#744600', fail: '#a02a1a', panel: '#efe4ca', desk: '#50422e',
    g: { ink: '#2a1e12', light: '#fff2d2', rim: '#2a1e12', seal: '#a52e1e', sealText: '#efe2c4', lamp: '#a02a1a', gold: 0 } },
  dawn: { dark: 0, bg: '#f5ece6', text: '#2c2526', strong: '#160f10', text2: '#6b5d5c', faint: '#bdaca6', tone: '#46302e', accent: '#7c4655', caret: '#b2323a', warn: '#ab2f33', onwarn: '#fff6ee', low: '#835012', fail: '#ab2f33', panel: '#fbf5f0', desk: '#4f4443',
    g: { ink: '#2b2226', light: '#ffffff', rim: '#2b2226', seal: '#b63a34', sealText: '#f7ede6', lamp: '#b2323a', gold: 0 } },
  night: { dark: 0, bg: '#e6e8ea', text: '#20262c', strong: '#0b1014', text2: '#575f67', faint: '#a6aeb5', tone: '#26323e', accent: '#2f556e', caret: '#a83326', warn: '#a52f22', onwarn: '#fff6ee', low: '#7a4c0c', fail: '#a52f22', panel: '#f2f4f5', desk: '#3f474f',
    g: { ink: '#151c24', light: '#ffffff', rim: '#151c24', seal: '#ae3526', sealText: '#eceeef', lamp: '#a83326', gold: 0 } },
};

export const TABLE = { dark: DARK, light: LIGHT };
export const palette = (sky) => pickPalette(TABLE, sky);
/** 墨笔在面板上的颜色：深色纸上用淡墨，磁青纸上用金。 */
export const penColor = (p) => (p.g.gold > 0.5 ? p.g.light : p.dark ? '#d8d5cb' : p.g.ink);

export const varsOf = (p) => ({
  ...baseVars(p), ...(p.text2panel ? { 'ink-2': p.text2panel, 'ink-3': p.text2panel } : {}),
  hot: p.warn, low: p.low, seal: p.g.seal, 'seal-text': p.g.sealText, chosen: p.text, pen: penColor(p), 'badge-paper': p.panel, 'badge-hill': p.dark ? p.g.rim : p.g.ink,
  sel: alpha(p.tone, p.dark ? 0.1 : 0.075), edge: alpha(p.tone, p.dark ? 0.24 : 0.16),
  figure: '500 22px/1', 'figure-large': '500 48px/1.05', 'font-number': '"Suite Cormorant", Georgia, serif', 'label-weight': '400',
  'font-label': '"Suite Kai", "LXGW WenKai", "Kaiti SC", KaiTi, STKaiti, serif',
  'round-1': '0px', 'round-2': '2px', 'round-3': '0px', 'pop-round': '0px',
  'pop-shadow': p.dark ? `0 0 0 1px ${alpha(p.tone, 0.16)}, 0 12px 32px rgb(0 0 0 / 0.55)` : '0 1px 2px rgb(0 0 0 / 0.18), 0 22px 50px -16px rgb(0 0 0 / 0.45)',
});

export const ORCA = {
  dark: { bubble: 'rgb(222 216 200 / 0.07)', edge: 'rgb(222 216 200 / 0.08)', current: 'rgb(222 216 200 / 0.12)', word: '#8fb2c6', name: '#fbf9f2', bold: 'bold', text: '#d0bb7c', plain: '#d2cfc6', link: '#a5c3d2',
    red: '#ee7462', green: '#a3bf8c', yellow: '#d9b566', blue: '#8fb2c6', magenta: '#c4a3bd', cyan: '#93bdb8',
    bright: { red: '#ff9c8c', green: '#c0d8ac', yellow: '#efd08c', blue: '#b3cfdf', magenta: '#dcc2d6', cyan: '#b6d7d3' } },
  // 近处的山从侧栏底下穿过去，浅色里次要的字压深一档，落在山上也看得清
  light: { bubble: 'rgb(40 36 28 / 0.055)', edge: 'rgb(40 36 28 / 0.09)', current: 'rgb(40 36 28 / 0.12)', muted: '#3f3b34', word: '#2f5570', name: '#0f0e0c', bold: 'bold', text: '#7a5510', plain: '#2e2b25', link: '#2f5f73',
    red: '#b8321f', green: '#466018', yellow: '#7a5510', blue: '#2f5570', magenta: '#7a3f6c', cyan: '#26645f' },
};

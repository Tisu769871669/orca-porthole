// 子午的颜色。g 是画面：plate/plate2 板的上下两头 · metal 冷的反光 · metal2 暖的反光 · edge 黄铜 · tick 刻度 · hand 指针 · lit 亮起来的那点光 · scan 思考时扫过板子的光
import { alpha, pickPalette } from '../../_kit/math.js';
import { baseVars } from '../../_kit/vars.js';

const DARK = {
  night: { dark: 1, bg: '#0c0f18', text: '#e2e1dc', strong: '#ffffff', text2: '#969aa8', faint: '#4c5160', tone: '#cdb27d', accent: '#cfa862', caret: '#e8c987', warn: '#ffb03a', onwarn: '#241500', fail: '#ff7660', panel: '#10141f',
    g: { plate: '#111728', plate2: '#0e131f', metal: '#8ea6d8', metal2: '#d9b06a', edge: '#d2ab66', tick: '#cdb27d', hand: '#f2d9a2', lit: '#ffe3a6', scan: '#86b4ff', lamp: '#ffb03a' } },
  dawn: { dark: 1, bg: '#11181b', text: '#e4e4e0', strong: '#ffffff', text2: '#97a3a4', faint: '#4f5c5f', tone: '#dea88c', accent: '#dc9f82', caret: '#f3c3aa', warn: '#ffb84d', onwarn: '#241500', fail: '#ff7a6c', panel: '#151e21',
    g: { plate: '#172225', plate2: '#131b1e', metal: '#8fc0c4', metal2: '#e2a386', edge: '#dc9f82', tick: '#d3a18a', hand: '#ffd9c4', lit: '#ffdcc6', scan: '#7fd6da', lamp: '#ffb84d' } },
  day: { dark: 1, bg: '#0d1420', text: '#e1e5ec', strong: '#ffffff', text2: '#929db0', faint: '#475366', tone: '#a9bbdc', accent: '#93b3f2', caret: '#cfdcff', warn: '#ffb648', onwarn: '#241500', fail: '#ff7a68', panel: '#121a29',
    g: { plate: '#141e30', plate2: '#101827', metal: '#a4bde8', metal2: '#cbb98e', edge: '#b9ab84', tick: '#a9b6cf', hand: '#dbe5ff', lit: '#cfe0ff', scan: '#7eaeff', lamp: '#ffb648' } },
  dusk: { dark: 1, bg: '#16120e', text: '#e8e0d4', strong: '#ffffff', text2: '#a89b89', faint: '#61564a', tone: '#d2ae7c', accent: '#d59a58', caret: '#f5cb90', warn: '#ffb145', onwarn: '#241500', fail: '#ff7862', panel: '#1c1712',
    g: { plate: '#211a13', plate2: '#1a150f', metal: '#a9b4a8', metal2: '#e0a45c', edge: '#cf9550', tick: '#cda778', hand: '#ffdcae', lit: '#ffd9a0', scan: '#7fd0c0', lamp: '#ffb145' } },
};
const LIGHT = {
  day: { dark: 0, bg: '#f8f5ed', text: '#262830', strong: '#0d0f16', text2: '#626571', faint: '#b1b0ab', tone: '#283c78', accent: '#2a4aa0', caret: '#2a4aa0', warn: '#944c00', onwarn: '#ffffff', fail: '#b23a28', panel: '#fbf9f3',
    g: { plate: '#f4f0e5', plate2: '#efeadd', metal: '#ffffff', metal2: '#d8c49a', edge: '#9c8450', tick: '#4a5474', hand: '#1f3f9a', lit: '#3a63d8', scan: '#5b86f0', lamp: '#f7a11b' } },
  dusk: { dark: 0, bg: '#ebe0ca', text: '#33291d', strong: '#1b140b', text2: '#5d5039', faint: '#b9a98a', tone: '#5a411e', accent: '#1f6660', caret: '#1f6660', warn: '#8a4000', onwarn: '#ffffff', fail: '#a4301f', panel: '#f0e7d4',
    g: { plate: '#e4d8bd', plate2: '#ddd0b2', metal: '#fff6e0', metal2: '#c69a56', edge: '#86652f', tick: '#5a4a30', hand: '#1f6660', lit: '#2f8f84', scan: '#3fb0a2', lamp: '#ee8f12' } },
  dawn: { dark: 0, bg: '#f6efe9', text: '#30272a', strong: '#190f13', text2: '#6c5d60', faint: '#bfaea9', tone: '#7a4436', accent: '#9a4b33', caret: '#9a4b33', warn: '#994700', onwarn: '#ffffff', fail: '#b1323a', panel: '#fbf6f1',
    g: { plate: '#f2e8df', plate2: '#ece0d5', metal: '#ffffff', metal2: '#dfb296', edge: '#a87253', tick: '#6d504a', hand: '#8c3f29', lit: '#d0694a', scan: '#ec8f6c', lamp: '#f5971f' } },
  night: { dark: 0, bg: '#e9ecf1', text: '#242939', strong: '#0e1220', text2: '#5b6274', faint: '#a9b0bf', tone: '#35446e', accent: '#3b4f96', caret: '#3b4f96', warn: '#8f4a00', onwarn: '#ffffff', fail: '#a93240', panel: '#f3f5f8',
    g: { plate: '#e3e7ee', plate2: '#dbe0e9', metal: '#ffffff', metal2: '#cbb98f', edge: '#857447', tick: '#48526e', hand: '#2d428c', lit: '#4a66c8', scan: '#6c8cf0', lamp: '#f39a1c' } },
};

export const TABLE = { dark: DARK, light: LIGHT };
export const palette = (sky) => pickPalette(TABLE, sky);

export const varsOf = (p) => ({
  ...baseVars(p),
  plate: p.g.plate, brass: p.g.edge, tick: p.g.tick, hand: p.g.hand, lit: p.g.lit,
  sel: alpha(p.tone, p.dark ? 0.1 : 0.09), rule: alpha(p.tone, 0.17), edge: alpha(p.tone, p.dark ? 0.32 : 0.28),
  'font-number': '"Suite Spectral", Georgia, serif', 'font-label': '"Suite Song", "Source Han Serif SC", "Noto Serif CJK SC", "Songti SC", SimSun, serif', 'label-weight': '400',
  'round-1': '2px', 'round-2': '3px', 'round-3': '3px', 'pop-round': '4px',
  'pop-shadow': `0 0 0 1px ${alpha(p.tone, p.dark ? 0.32 : 0.28)}, 0 0 0 4px ${p.panel}, 0 0 0 5px ${alpha(p.tone, p.dark ? 0.32 : 0.28)}, 0 26px 60px -16px rgb(0 0 0 / 0.5)`,
});

export const ORCA = {
  dark: { bubble: 'rgb(205 178 125 / 0.07)', edge: 'rgb(205 178 125 / 0.14)', current: 'rgb(205 178 125 / 0.2)', word: '#d8b26a', name: '#8fb6e8', text: '#b4c98f', plain: '#d3d4d8',
    red: '#f5806c', green: '#a5c98f', yellow: '#d8b26a', blue: '#8fb6e8', magenta: '#c9a5dc', cyan: '#86c8cc',
    bright: { red: '#ffab99', green: '#c3e0ae', yellow: '#f2d08e', blue: '#b3d0f5', magenta: '#dfc3ee', cyan: '#aee0e3' } },
  light: { bubble: 'rgb(40 60 120 / 0.06)', edge: 'rgb(40 60 120 / 0.15)', current: 'rgb(40 60 120 / 0.2)', word: '#8a4b12', name: '#234a9c', text: '#476018', plain: '#2c2f3a',
    red: '#b23a28', green: '#476018', yellow: '#7d5a00', blue: '#234a9c', magenta: '#7a3a86', cyan: '#1f6469' },
};

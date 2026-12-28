"""把印章上的字从霞鹜文楷取成轮廓，按笔画的外框居中。用法: seals.py 放原始字体的目录（tools/fonts.py 下载到的那个）"""
import os, sys
from fontTools.ttLib import TTFont
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.boundsPen import BoundsPen
from fontTools.pens.transformPen import TransformPen

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
font = TTFont(f'{sys.argv[1]}/wenkai.ttf')
glyphs, names, unit = font.getGlyphSet(), font.getBestCmap(), 100 / font['head'].unitsPerEm
lines = []
for key, char in dict(go='行', stop='止', wait='候', done='成', wrong='误', on='开', off='关', left='余').items():
    glyph = glyphs[names[ord(char)]]
    bounds = BoundsPen(glyphs)
    glyph.draw(bounds)
    x0, y0, x1, y1 = bounds.bounds
    pen = SVGPathPen(glyphs, ntos=lambda v: f'{v:.1f}'.rstrip('0').rstrip('.'))
    glyph.draw(TransformPen(pen, (unit, 0, 0, -unit, -unit * (x0 + x1) / 2, unit * (y0 + y1) / 2)))
    lines.append(f"  {key}: '{pen.getCommands()}', // {char}")
open(f'{ROOT}/src/skins/yuanshan/lib/glyphs.js', 'w', encoding='utf8').write('// 由 tools/seals.py 从霞鹜文楷（SIL OFL 1.1，许可证在 licenses/）取的字形，一个字 100 见方，笔画外框的中心在原点。\nexport const GLYPHS = {\n' + '\n'.join(lines) + '\n};\n')

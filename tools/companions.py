"""把 companions/ 的素材和播放模块转成皮肤能用的样子：companions.py
素材 assets/*.js（base64）→ 皮肤的 assets/*.bin（省四分之一）；播放模块和各种动物的习性 → src/skins/_kit/ 里同名的（只改开头和结尾，好让打包器认得）。
companions/ 更新以后重跑一次。"""
import json, os, re, struct

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
HOME = {'qiming': ['seal', 'crab', 'seal.more', 'crab.more'], 'ziwu': ['owl', 'owl.more'], 'yuanshan': ['rabbit', 'rabbit.more']}


def pack(name, out):
    import base64
    text = open(f'{ROOT}/companions/assets/{name}.js', encoding='utf8').read()
    data = json.loads(text[text.index('=', text.index(f'["{name}"]')) + 1:].strip().rstrip(';'))
    blob = b''
    for clip in data['clips'].values():
        raw = base64.b64decode(clip['data'])
        clip['data'] = [len(blob), len(raw)]
        blob += raw
    head = json.dumps(data, ensure_ascii=False, separators=(',', ':')).encode()
    with open(out, 'wb') as f:
        f.write(struct.pack('<I', len(head)) + head + blob)
    print(f'{os.path.relpath(out, ROOT)}  {os.path.getsize(out) / 1000:.0f} KB  {" ".join(data["clips"])}')


for skin, names in HOME.items():
    os.makedirs(f'{ROOT}/src/skins/{skin}/assets', exist_ok=True)
    for name in names:
        if os.path.exists(f'{ROOT}/companions/assets/{name}.js'):
            pack(name, f'{ROOT}/src/skins/{skin}/assets/{name}.bin')

def module(name, out, changes, head=''):
    code = open(f'{ROOT}/companions/{name}.js', encoding='utf8').read()
    for old, new in changes:
        assert code.count(old) == 1, old
        code = code.replace(old, new)
    open(f'{ROOT}/src/skins/_kit/{out}.js', 'w', encoding='utf8').write(f'// 由 tools/companions.py 从 companions/{name}.js 生成，别直接改。\n{head}{code}')


START = '(function (G) {'
module('roam', 'roam', [(START, 'export const CompanionRoam = (function (G) {'), ('G.CompanionRoam = {', 'return {')])
ROAM, LIFE = ('} = G.CompanionRoam;', '} = CompanionRoam;'), ('} = G.CompanionLife;', '} = CompanionLife;')
FROM_ROAM, FROM_LIFE = "import { CompanionRoam } from './roam.js';\n", "import { CompanionLife } from './life.js';\n"
module('life', 'life', [(START, 'export const CompanionLife = (function (G) {'), ROAM, ('G.CompanionLife = {', 'return {')], FROM_ROAM)
# 习性一种皮肤一份，谁用谁带
for kind in ('sea', 'owl', 'rabbit'):
    if os.path.exists(f'{ROOT}/companions/habits.{kind}.js'):
        module(f'habits.{kind}', f'habits.{kind}', [(START, f'export const {kind} = (function (G) {{'), ROAM, LIFE, ('G.CompanionHabits = Object.assign(G.CompanionHabits ?? {}, {', 'return ({')], FROM_ROAM + FROM_LIFE)
module('companions', 'companions', [(START, 'export const Companions = (function (G) {'), LIFE, ('G.Companions = {', 'return {'), ('function bytes(b64) {', "function bytes(b64) { if (typeof b64 !== 'string') return b64;")], FROM_LIFE)

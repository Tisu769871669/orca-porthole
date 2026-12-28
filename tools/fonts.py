"""给三套皮肤做字体子集，只留用到的字。用法: fonts.py 放原始字体的目录
从上游下载缺少的原始字体，后续运行复用这份缓存。
用到的汉字从界面文字里收：src/parts、src/shared、src/identity.mjs、皮肤名、皮肤自己写的字。文字改了重跑一次。"""
import glob, os, re, subprocess, sys, urllib.parse, urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RAW = sys.argv[1]
os.makedirs(RAW, exist_ok=True)
GOOGLE = 'https://raw.githubusercontent.com/google/fonts/d50d12f162efc7bde4ce60f64b03949c56c9f317/ofl/'
NOTO = 'https://raw.githubusercontent.com/notofonts/noto-cjk/4efc595762d1f4b4fa504bccfe8e59de91fda063/Serif/'

files = glob.glob(f'{ROOT}/src/parts/**/*.js', recursive=True) + glob.glob(f'{ROOT}/src/shared/*.mjs') + [f'{ROOT}/src/identity.mjs'] + glob.glob(f'{ROOT}/src/skins/*/skin.json')
for skin in ('qiming', 'ziwu', 'yuanshan'):
    files += glob.glob(f'{ROOT}/src/skins/{skin}/**/*.js', recursive=True)
text = ''.join(open(f, encoding='utf8').read() for f in files)
text = re.sub(r'(?m)(?<![:\'"])//.*$', '', re.sub(r'(?s)/\*.*?\*/', '', text))
cjk = ''.join(sorted({c for c in text if 0x2E80 < ord(c) < 0xFF00})) + '，。：；！？（）“”‘’、…·'
latin = ''.join(chr(i) for i in range(32, 127)) + '·–—’“”…¥€£'
digits = '0123456789%.,:+-/kKM ¥$€£'


def fetch(name, url):
    path = f'{RAW}/{name}'
    if not os.path.exists(path):
        urllib.request.urlretrieve(url, path + '.part')
        os.replace(path + '.part', path)
    return path


def google(family, name):
    return fetch(name, GOOGLE + family + '/' + urllib.parse.quote(name))


def cut(skin, name, src, chars):
    out = f'{ROOT}/src/skins/{skin}/assets/{name}.woff2'
    os.makedirs(os.path.dirname(out), exist_ok=True)
    subprocess.run([sys.executable, '-m', 'fontTools.subset', src, '--text=' + chars, '--flavor=woff2', '--output-file=' + out,
                    '--layout-features=kern,lnum,tnum,liga', '--no-hinting'], check=True)
    print(f'{skin}/{name}.woff2  {os.path.getsize(out) / 1000:.0f} KB')


def license(skin, name, url):
    folder = f'{ROOT}/src/skins/{skin}/licenses'
    os.makedirs(folder, exist_ok=True)
    if not os.path.exists(f'{folder}/{name}.txt'):
        urllib.request.urlretrieve(url, f'{folder}/{name}.txt')


OFL = GOOGLE + '{}/OFL.txt'
cut('qiming', 'jost', google('jost', 'Jost[wght].ttf'), digits)
license('qiming', 'Jost-OFL', OFL.format('jost'))
cut('ziwu', 'spectral', google('spectral', 'Spectral-Light.ttf'), latin)
cut('ziwu', 'song', fetch('NotoSerifSC.otf', NOTO + 'OTF/SimplifiedChinese/NotoSerifCJKsc-Regular.otf'), latin + cjk)
license('ziwu', 'Spectral-OFL', OFL.format('spectral'))
license('ziwu', 'NotoSerifSC-OFL', NOTO + 'LICENSE')
cut('yuanshan', 'cormorant', google('cormorantgaramond', 'CormorantGaramond[wght].ttf'), latin)
cut('yuanshan', 'kai', fetch('wenkai.ttf', 'https://github.com/lxgw/LxgwWenKai/releases/download/v1.510/LXGWWenKai-Regular.ttf'), latin + cjk)
license('yuanshan', 'CormorantGaramond-OFL', OFL.format('cormorantgaramond'))
license('yuanshan', 'LXGWWenKai-OFL', 'https://raw.githubusercontent.com/lxgw/LxgwWenKai/main/OFL.txt')

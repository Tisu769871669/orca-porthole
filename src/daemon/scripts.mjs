// 准备要注入的东西，分两份：
//   公共的  内核一段，每个部件的“意思”各一段
//   皮肤的  天色一段，每个部件的“画法”各一段，外加素材
// 分开放，哪一段写坏了，连语法都不对，也只丢它自己；换皮肤时公共的那份不动。
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PAGE_KEY, SCRIPT_SCHEME } from '../identity.mjs';
import { bundle } from './bundle.mjs';
import { readTheme } from './look.mjs';

const SRC = fileURLToPath(new URL('../', import.meta.url));
const HANDLE = `globalThis[Symbol.for(${JSON.stringify(PAGE_KEY)})]`;

export const LIMITS = { code: 600_000, assets: 1_500_000 };
// 名字里带 .more. 的不急：换皮肤时不等它，换好以后再送。伙伴走动、换花样的那些段落就是。
const LATER = /\.more\.[a-z0-9]+$/;
const MIME = {
  '.png': 'image/png', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.avif': 'image/avif', '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2', '.json': 'application/json', '.txt': 'text/plain', '.glsl': 'text/plain',
  '.bin': 'application/octet-stream',
};
// 画法里直接用这些，换皮肤时内核没法替它收尾。
const RAW = /\b(?:addEventListener|setInterval|setTimeout|requestAnimationFrame|MutationObserver|ResizeObserver)\b/;

const hash = (parts) => createHash('sha256').update(parts.join('\0')).digest('hex').slice(0, 12);
const names = (dir, test) => (fs.existsSync(dir) ? fs.readdirSync(dir).filter(test).sort() : []);
const roots = (extra) => [SRC, ...(extra ? [path.resolve(extra)] : [])];

/** @param extra 另外一个目录，里面也有 parts/ 和 skins/，测试和试做时用 */
export function buildCommon({ extra } = {}) {
  const errors = [];
  const scripts = [];
  for (const root of roots(extra)) {
    for (const file of names(path.join(root, 'parts'), (name) => name.endsWith('.js'))) {
      const id = file.slice(0, -3);
      try {
        scripts.push({
          name: `部件 ${id}`, kind: 'part',
          source: bundle(path.join(root, 'parts', file), { url: `${SCRIPT_SCHEME}://parts/${id}.js`, run: `${HANDLE}?.register($main.default);` }),
        });
      } catch (error) {
        errors.push(`部件 ${id} 打包失败：${error.message}`);
      }
    }
  }
  // 内容一变，版本号就变；窗口里的旧内核会自己拆掉让位。
  const kernel = (build) => bundle(path.join(SRC, 'page', 'boot.js'), { url: `${SCRIPT_SCHEME}://kernel.js`, run: `$main.default(${JSON.stringify(build)});` });
  const build = hash([kernel(''), ...scripts.map((script) => script.source)]);
  scripts.unshift({ name: '内核', kind: 'kernel', source: kernel(build) });
  return { build, scripts, errors };
}

/** 有哪些皮肤。只读每套的 skin.json，不跑它的代码。 */
export function listSkins({ extra } = {}) {
  const found = [];
  for (const root of roots(extra)) {
    for (const id of names(path.join(root, 'skins'), (name) => /^[a-z][a-z0-9-]*$/.test(name))) {
      const dir = path.join(root, 'skins', id);
      const file = path.join(dir, 'skin.json');
      if (!fs.existsSync(file)) continue;
      let info = {};
      try { info = JSON.parse(fs.readFileSync(file, 'utf8')); } catch {}
      found.push({ id, dir, name: { zh: String(info.name?.zh ?? id), en: String(info.name?.en ?? id) }, order: Number(info.order) || 0 });
    }
  }
  return found.sort((a, b) => a.order - b.order || (a.id < b.id ? -1 : 1));
}

/** 读一套皮肤。读不成就在 error 里说为什么；个别画法写坏了只记在 notes 里。 */
export function loadSkin({ id, dir, name }, { commonBytes = 0 } = {}) {
  const notes = [];
  const pieces = [];
  const assets = [];
  let error = null;
  try {
    pieces.push({ part: null, file: path.join(dir, 'skin.js') });
    for (const file of names(path.join(dir, 'draw'), (item) => item.endsWith('.js'))) pieces.push({ part: file.slice(0, -3), file: path.join(dir, 'draw', file) });
    for (const file of names(path.join(dir, 'assets'), (item) => !item.startsWith('.'))) {
      const mime = MIME[path.extname(file).toLowerCase()];
      if (!mime) throw new Error(`不认识的素材格式：${file}`);
      const bytes = fs.readFileSync(path.join(dir, 'assets', file));
      assets.push({ name: file, mime, bytes: bytes.length, base64: bytes.toString('base64'), later: LATER.test(file) });
    }
    if (total(assets) > LIMITS.assets) throw new Error(`素材 ${Math.round(total(assets) / 1000)} KB，超过 ${LIMITS.assets / 1000} KB`);
  } catch (thrown) {
    error = thrown.message;
  }
  const pack = (build) => pieces.flatMap(({ part, file }) => {
    const url = part ? `${SCRIPT_SCHEME}://draw/${build}/${part}.js` : `${SCRIPT_SCHEME}://skin/${build}.js`;
    const run = part ? `${HANDLE}?.stageDraw(${JSON.stringify(build)}, ${JSON.stringify(part)}, $main.default);` : `${HANDLE}?.stageSkin(${JSON.stringify(build)}, $main.default);`;
    try {
      return [{ name: part ? `${id} 的 ${part}` : `${id} 的天色`, kind: part ? 'draw' : 'skin', source: bundle(file, { url, run }) }];
    } catch (thrown) {
      const text = `${part ? `画法 ${part}` : 'skin.js'} 打包失败：${thrown.message}`;
      if (part) notes.push(text);
      else error ??= text;
      return [];
    }
  });
  const build = error ? hash([id, error]) : hash([id, ...pack('').map((script) => script.source), ...assets.flatMap((item) => [item.name, item.base64])]);
  notes.length = 0;
  const scripts = error ? [] : pack(build);
  const code = commonBytes + sizes(scripts).reduce((sum, item) => sum + item.bytes, 0);
  if (code > LIMITS.code) error ??= `公共代码加这套皮肤有 ${Math.round(code / 1000)} KB，超过 ${LIMITS.code / 1000} KB`;
  for (const { part, file } of error ? [] : pieces) {
    if (part && RAW.test(fs.readFileSync(file, 'utf8'))) notes.push(`画法 ${part} 直接用了浏览器的监听或定时器，请改用 ctx.on / ctx.after / ctx.animate，不然换皮肤时会漏`);
  }
  const theme = readTheme(dir, notes); // 配套的 Orca 主题，没有就不换
  return { id, name, build, error, notes, theme, scripts: error ? [] : scripts, assets: error ? [] : assets };
}

const total = (list) => list.reduce((sum, item) => sum + item.bytes, 0);

export function sizes(scripts) {
  return scripts.map(({ name, kind, source }) => ({ name, kind, bytes: Buffer.byteLength(source) }));
}

// 把一个 ES 模块和它引用的文件拼成一段能直接注入的脚本。
// 只认下面这几种写法，别的一律报错，宁可打不出来也不打错：
//   import { a, b as c } from './x.js';      import x from './x.js';
//   export const / function / async function / class 名字      export default 表达式
import fs from 'node:fs';
import path from 'node:path';

const IMPORT = /^import\s+(?:([\w$]+)|\{([^}]*)\})\s+from\s+'(\.[^']+)';?[ \t]*$/gm;
const EXPORT_NAMED = /^export\s+(const|function|async function|class)\s+([\w$]+)/gm;
const EXPORT_DEFAULT = /^export\s+default\s+/gm;
const LEFTOVER = /^(?:import|export)\b.*$/m;

function lineOf(text, index) {
  return text.slice(0, index).split('\n').length;
}

/**
 * 去掉注释，注入的代码能小一成多。空行留着，报错的行号还对得上。
 * 反引号字符串里的一概不碰（那里面可能是样式、着色器）；数不清在不在里面时就留着。
 * 行尾的只认“空白、//、空格”开头，后面还不能有引号：真在字符串里的，收尾的引号一定在它后面。
 */
export function dropComments(source) {
  let ticks = 0;
  let inside = false;
  return source.split('\n').map((line) => {
    if (inside) {
      inside = !line.includes('*/');
      return '';
    }
    if (ticks % 2 === 0) {
      if (/^\s*\/\//.test(line)) return '';
      if (/^\s*\/\*/.test(line) && (!line.includes('*/') || /\*\/\s*$/.test(line))) {
        inside = !line.includes('*/');
        return '';
      }
    }
    const before = ticks;
    ticks += line.match(/(?<!\\)`/g)?.length ?? 0;
    const tail = /\s+\/\/ [^'"`]*$/.exec(line);
    const open = tail && (before + (line.slice(0, tail.index).match(/(?<!\\)`/g)?.length ?? 0)) % 2; // 那里还在反引号里
    return tail && !open ? line.slice(0, tail.index) : line;
  }).join('\n');
}

function transform(file, idOf) {
  const source = dropComments(fs.readFileSync(file, 'utf8'));
  const names = [];
  let hasDefault = false;
  const body = source
    .replace(IMPORT, (_all, whole, list, spec) => {
      const target = idOf(path.resolve(path.dirname(file), spec));
      if (whole) return `const ${whole} = ${target}.default;`;
      const picked = list.split(',').map((part) => part.trim()).filter(Boolean)
        .map((part) => part.replace(/^([\w$]+)\s+as\s+([\w$]+)$/, '$1: $2'));
      return `const { ${picked.join(', ')} } = ${target};`;
    })
    .replace(EXPORT_NAMED, (_all, kind, name) => {
      names.push(name);
      return `${kind} ${name}`;
    })
    .replace(EXPORT_DEFAULT, () => {
      if (hasDefault) throw new Error(`${file} 有两个 export default`);
      hasDefault = true;
      return 'const $default = ';
    });
  const left = LEFTOVER.exec(body);
  if (left) throw new Error(`${file}:${lineOf(body, left.index)} 打包器不认识这种写法：${left[0].trim()}`);
  if (hasDefault) names.push('default: $default');
  return `(() => {\n${body}\nreturn { ${names.join(', ')} };\n})()`;
}

/** @param run 收尾的一句，里面的 $main 就是入口文件的导出。@returns {string} 一段自执行脚本 */
export function bundle(entry, { url, run }) {
  const ids = new Map();
  const parts = [];
  const open = new Set();
  const visit = (file) => {
    if (ids.has(file)) return ids.get(file);
    if (open.has(file)) throw new Error(`循环引用：${file}`);
    open.add(file);
    const code = transform(file, visit);
    open.delete(file);
    const id = `$m${ids.size}`;
    ids.set(file, id);
    parts.push(`const ${id} = ${code};`);
    return id;
  };
  const main = visit(path.resolve(entry));
  return `(() => { 'use strict';\n${parts.join('\n')}\nconst $main = ${main};\n${run}\n})();\n//# sourceURL=${url}\n`;
}

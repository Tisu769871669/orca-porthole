// 日志：一个文件，最多约 256 KB，超了就从头写。邮箱、令牌、网址写进去之前先抹掉。
import fs from 'node:fs';
import path from 'node:path';

const MAX_BYTES = 256 * 1024;

export function scrub(value) {
  return String(value?.message ?? value ?? '')
    .split(/\r?\n/, 1)[0]
    .replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '')
    .replace(/\b(authorization|cookie|set-cookie)["']?\s*[:=].*$/i, '$1=[已隐藏]')
    .replace(/\b((?:access|refresh|id|oauth)?[ _-]?token|api[ _-]?key|password|passwd|secret)["']?\s*[:=]\s*(?:"[^"]*"|'[^']*'|[^\s,;}]+)/gi, '$1=[已隐藏]')
    .replace(/\b(?:Basic|Bearer)\s+[\w.~+/=-]+/gi, '[已隐藏]')
    .replace(/\b(?:ya29\.|gh[pousr]_|sk-)[\w.-]+|\beyJ[\w-]+\.[\w-]+\.[\w-]+/g, '[已隐藏]')
    .replace(/[\w.%+-]+(?:@|%40)[\w.-]+\.[a-z]{2,}/gi, '[邮箱]')
    .replace(/\b(?:https?|wss?):\/\/[^\s"'<>]+/gi, '[网址]')
    .slice(0, 300);
}

export function createLog(file, { echo = false } = {}) {
  let last = '';
  let repeated = 0;
  const write = (line) => {
    if (echo) console.log(line);
    if (!file) return;
    try {
      fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
      const big = fs.existsSync(file) && fs.statSync(file).size > MAX_BYTES;
      fs.writeFileSync(file, `${line}\n`, { flag: big ? 'w' : 'a', mode: 0o600 });
    } catch {}
  };
  return (message) => {
    const text = scrub(message);
    if (text === last) {
      repeated += 1;
      return;
    }
    const stamp = new Date().toISOString();
    if (repeated) write(`${stamp} （上一条又出现 ${repeated} 次）`);
    last = text;
    repeated = 0;
    write(`${stamp} ${text}`);
  };
}

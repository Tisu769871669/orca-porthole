// 写文件只走这里：先把新内容完整写进临时文件并落盘，再改名顶替。
// 任何一刻断电，正式文件要么是旧的完整内容，要么是新的完整内容。
import nodeFs from 'node:fs';
import path from 'node:path';

const TEMP = /\.tmp-\d+$/;

function pause(ms) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

export function writeAtomic(file, text, { fs = nodeFs } = {}) {
  const temp = `${file}.tmp-${process.pid}`;
  let fd;
  try {
    fd = fs.openSync(temp, 'w', 0o600);
    fs.writeSync(fd, text);
    fs.fsyncSync(fd);
    fs.closeSync(fd);
    fd = undefined;
    // Windows 上杀毒软件会短暂占住文件，改名失败就等一下再试。
    for (let left = 5; ; left -= 1) {
      try {
        fs.renameSync(temp, file);
        break;
      } catch (error) {
        if (left <= 1 || !['EPERM', 'EBUSY', 'EACCES'].includes(error.code)) throw error;
        pause(60);
      }
    }
  } catch (error) {
    if (fd !== undefined) try { fs.closeSync(fd); } catch {}
    try { fs.rmSync(temp, { force: true }); } catch {}
    throw error;
  }
  // 改名这件事本身也要落盘；Windows 打不开目录句柄，跳过。
  try {
    const dir = fs.openSync(path.dirname(file), 'r');
    try { fs.fsyncSync(dir); } finally { fs.closeSync(dir); }
  } catch {}
}

/** 清掉上次断电留下的半截临时文件；只认自己的命名格式。 */
export function sweepTemps(file, { fs = nodeFs } = {}) {
  const dir = path.dirname(file);
  const base = path.basename(file);
  let names = [];
  try { names = fs.readdirSync(dir); } catch { return; }
  for (const name of names) {
    if (name.startsWith(`${base}.tmp-`) && TEMP.test(name)) fs.rmSync(path.join(dir, name), { force: true });
  }
}

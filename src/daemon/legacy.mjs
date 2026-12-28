// 第一次启动时，从旧版外观的设置里带三项过来：语言、动静、总开关。
// 旧文件只读：不改、不改名、不备份，也不在旁边建任何文件。
import fs from 'node:fs';
import path from 'node:path';
import { windowsStartupDir } from './paths.mjs';

// 旧版自己的名字，只用来找它，别处不用。
export const LEGACY_STARTUP = 'orca-obsidian-prism-daemon.vbs';
export const LEGACY_SETTINGS = 'user-config.state.json';

const MOTION = { ultra: 'lively', standard: 'lively', subtle: 'calm', off: 'still' };

/** 旧版设置 → 新版三项。缺的、写坏的按旧版的默认值算。 */
export function convertLegacy(raw) {
  const old = raw && typeof raw === 'object' ? raw : {};
  return {
    language: ['auto', 'zh', 'en'].includes(old.language) ? old.language : 'auto',
    motion: MOTION[old.motionLevel] ?? MOTION.ultra,
    enabled: typeof old.enabled === 'boolean' ? old.enabled : true,
  };
}

/** 开机脚本里依次是 node 和后台程序的完整路径，引号是双写的；后台程序往上两级就是安装目录。 */
export function installDirFromStartup(buffer) {
  const text = buffer[0] === 0xff && buffer[1] === 0xfe ? buffer.toString('utf16le', 2) : buffer.toString('utf8');
  const run = /\.Run\s+"((?:[^"\r\n]|"")*)"/i.exec(text);
  if (!run) return null;
  const quoted = [...run[1].replace(/""/g, '"').matchAll(/"([^"]+)"/g)].map((m) => m[1]);
  const daemon = quoted.find((item) => /[\\/]src[\\/]daemon\.mjs$/i.test(item));
  if (!daemon) return null;
  const p = daemon.includes('\\') ? path.win32 : path.posix;
  return p.dirname(p.dirname(daemon));
}

export function findLegacySettings({ from, ...opts } = {}) {
  if (from) return from.endsWith('.json') ? from : path.join(from, LEGACY_SETTINGS);
  if ((opts.platform ?? process.platform) !== 'win32') return null;
  try {
    const dir = installDirFromStartup(fs.readFileSync(path.win32.join(windowsStartupDir(opts), LEGACY_STARTUP)));
    return dir ? path.win32.join(dir, LEGACY_SETTINGS) : null;
  } catch {
    return null;
  }
}

/** 找不到、读不了都返回 null，不算出错。 */
export function readLegacySettings(opts) {
  const file = findLegacySettings(opts);
  if (!file) return null;
  try {
    return convertLegacy(JSON.parse(fs.readFileSync(file, { encoding: 'utf8', flag: 'r' }).replace(/^\uFEFF/, '')));
  } catch {
    return null;
  }
}

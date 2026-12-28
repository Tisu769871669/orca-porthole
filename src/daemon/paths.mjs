// 所有落盘的位置。env、platform、home 都能传进来，测试时不会碰到真的用户目录。
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { SLUG, STARTUP_BASENAME } from '../identity.mjs';

export function configRoot({ env = process.env, platform = process.platform, home = os.homedir() } = {}) {
  if (platform === 'win32') return env.APPDATA || path.win32.join(home, 'AppData', 'Roaming');
  if (platform === 'darwin') return path.join(home, 'Library', 'Application Support');
  return env.XDG_CONFIG_HOME || path.join(home, '.config');
}

export function suitePaths(opts = {}) {
  const { platform = process.platform } = opts;
  const p = platform === 'win32' ? path.win32 : path;
  const root = configRoot(opts);
  const dir = p.join(root, SLUG);
  return {
    dir,
    settings: p.join(dir, 'settings.json'),
    settingsBackup: p.join(dir, 'settings.json.bak'),
    quota: p.join(dir, 'quota.json'),
    pages: p.join(dir, 'quota-pages.json'),
    sources: p.join(dir, 'sources.json'),
    look: p.join(dir, 'orca-theme.json'),
    plugin: p.join(dir, 'orca-plugin'),
    log: p.join(dir, 'daemon.log'),
    shortcuts: p.join(dir, 'shortcuts.json'),
    control: controlAddress(dir, platform),
    startup: startupFile(opts),
    launcher: p.join(dir, 'start-once.vbs'),
    madeStartupDir: p.join(dir, 'made-startup-dir'),
  };
}

/** 后台只许跑一份，也靠它收「停下」「现在怎样」这类命令：Windows 用命名管道，别的用套接字文件。 */
export function controlAddress(dir, platform = process.platform) {
  const tag = createHash('sha256').update(platform === 'win32' ? dir.toLowerCase() : dir).digest('hex').slice(0, 12);
  if (platform !== 'win32') {
    const file = path.join(dir, 'control.sock');
    // 套接字路径在 macOS 上最多 104 字节，太深的目录改放临时目录。
    return Buffer.byteLength(file) < 100 ? file : path.join(os.tmpdir(), `${SLUG}-${tag}.sock`);
  }
  return `\\\\.\\pipe\\${SLUG}-${tag}`;
}

export function windowsStartupDir(opts = {}) {
  return path.win32.join(configRoot({ ...opts, platform: 'win32' }), 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'Startup');
}

export function startupFile(opts = {}) {
  const { platform = process.platform } = opts;
  if (platform === 'win32') return path.win32.join(windowsStartupDir(opts), `${STARTUP_BASENAME}.vbs`);
  if (platform === 'linux') return path.join(configRoot(opts), 'autostart', `${STARTUP_BASENAME}.desktop`);
  return null; // macOS 还没做开机启动
}

/** Orca 自己的用户目录，调试端口写在里面的 DevToolsActivePort。 */
export function orcaDataDir({ orcaData, ...opts } = {}) {
  if (orcaData) return orcaData;
  const env = opts.env ?? process.env;
  if (env.ORCA_USER_DATA_PATH) return env.ORCA_USER_DATA_PATH;
  const p = (opts.platform ?? process.platform) === 'win32' ? path.win32 : path;
  return p.join(configRoot(opts), 'orca');
}

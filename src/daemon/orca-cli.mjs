// 备用路：页面里的接口万一改名，agent 状态改用 Orca 自己的命令行读。
// 一次要花半秒多处理器时间，所以平时不用它，用的时候也隔很久才问一次。
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { agentRows } from '../page/adapter/collect.js';

// 官方安装包里的位置：Windows 是 resources\bin\orca.exe，Linux 叫 orca-ide（避开 GNOME 的 orca），macOS 是 orca。
export function cliCandidates({ env = process.env, platform = process.platform, home = os.homedir() } = {}) {
  const p = platform === 'win32' ? path.win32 : path;
  const names = { win32: ['orca.exe'], linux: ['orca-ide', 'orca'], darwin: ['orca'] }[platform] ?? ['orca'];
  const fixed = {
    win32: [p.join(env.LOCALAPPDATA || p.join(home, 'AppData', 'Local'), 'Programs', 'orca', 'resources', 'bin', 'orca.exe')],
    linux: ['/opt/Orca/resources/bin/orca-ide'],
    darwin: ['/Applications/Orca.app/Contents/Resources/bin/orca'],
  }[platform] ?? [];
  const dirs = (env.PATH ?? env.Path ?? '').split(platform === 'win32' ? ';' : ':').filter(Boolean);
  return [...fixed, ...dirs.flatMap((dir) => names.map((name) => p.join(dir, name)))];
}

export async function readAgentsByCli({ dataDir, ...opts } = {}) {
  const file = cliCandidates(opts).find((candidate) => fs.existsSync(candidate));
  if (!file) return null;
  const env = { ...(opts.env ?? process.env), ORCA_USER_DATA_PATH: dataDir };
  delete env.ORCA_ENVIRONMENT;
  delete env.ORCA_PAIRING_CODE;
  const text = await new Promise((resolve) => {
    execFile(file, ['worktree', 'ps', '--json', '--limit', '200'], { env, timeout: 8000, maxBuffer: 16 * 1024 * 1024, windowsHide: true }, (error, stdout) => resolve(error ? '' : stdout));
  });
  try {
    const reply = JSON.parse(text);
    return reply.ok ? agentRows(reply.result.worktrees, 'local') : null;
  } catch {
    return null;
  }
}

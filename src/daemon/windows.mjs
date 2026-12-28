// 只在 Windows 上用的三件事：给 Orca 快捷方式加调试端口、写开机脚本、把后台放到窗口之外去跑。
// 都经过 PowerShell，参数走环境变量，路径里有空格、引号、中文都不怕。
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { writeAtomic } from './files.mjs';

export const DEBUG_FLAG = '--remote-debugging-port=0';
const UTF8 = '[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false)';
const HAS_FLAG = /(^|\s)"?--remote-debugging-port(?==|\s|"|$)/;

export function runPowerShell(lines, vars = {}) {
  return execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', [UTF8, "$ErrorActionPreference = 'Stop'", ...lines].join('; ')], {
    encoding: 'utf8', windowsHide: true, env: { ...process.env, ...vars }, stdio: ['ignore', 'pipe', 'pipe'], // 报错跟着异常走，不直接漏到用户的窗口里
  }).trim();
}

export const shortcutTool = {
  read: (file) => JSON.parse(runPowerShell([
    '$sc = (New-Object -ComObject WScript.Shell).CreateShortcut($env:SUITE_LNK)',
    '[PSCustomObject]@{ target = $sc.TargetPath; args = $sc.Arguments } | ConvertTo-Json -Compress',
  ], { SUITE_LNK: file })),
  write: (file, args) => runPowerShell([
    '$sc = (New-Object -ComObject WScript.Shell).CreateShortcut($env:SUITE_LNK)',
    '$sc.Arguments = [string]$env:SUITE_ARGS',
    '$sc.Save()',
  ], { SUITE_LNK: file, SUITE_ARGS: args }),
};

export function shortcutPaths({ env = process.env, home = os.homedir() } = {}) {
  const p = path.win32;
  const roaming = env.APPDATA || p.join(home, 'AppData', 'Roaming');
  const pinned = p.join(roaming, 'Microsoft', 'Internet Explorer', 'Quick Launch', 'User Pinned');
  const menu = p.join(roaming, 'Microsoft', 'Windows', 'Start Menu', 'Programs');
  return [
    p.join(home, 'Desktop', 'Orca.lnk'),
    ...(env.OneDrive ? [p.join(env.OneDrive, 'Desktop', 'Orca.lnk'), p.join(env.OneDrive, '桌面', 'Orca.lnk')] : []),
    p.join(menu, 'Orca.lnk'),
    p.join(menu, 'Orca', 'Orca.lnk'),
    p.join(pinned, 'TaskBar', 'Orca.lnk'),
    p.join(pinned, 'StartMenu', 'Orca.lnk'),
  ];
}

/** 加上调试端口。先把原来的参数记下来再改，中途断了也还原得回去；本来就有的不动，也不记。 */
export function patchShortcuts({ stateFile, files, tool = shortcutTool, exists = fs.existsSync }) {
  const state = exists(stateFile) ? JSON.parse(fs.readFileSync(stateFile, 'utf8')) : {};
  const results = [];
  for (const file of files.filter((item) => exists(item))) {
    const before = String(tool.read(file).args ?? '');
    if (HAS_FLAG.test(before)) {
      results.push({ file, status: state[file] ? '已加过' : '本来就有' });
      continue;
    }
    state[file] = { before, after: `${before}${before && !/\s$/.test(before) ? ' ' : ''}${DEBUG_FLAG}` };
    writeAtomic(stateFile, `${JSON.stringify(state, null, 2)}\n`);
    tool.write(file, state[file].after);
    results.push({ file, status: '已加上' });
  }
  return results;
}

/** 还原。只还原仍是我们改成的那个样子的；装完以后你自己又改过，就只去掉我们加的那一段。 */
export function restoreShortcuts({ stateFile, tool = shortcutTool, exists = fs.existsSync }) {
  if (!exists(stateFile)) return [];
  const state = JSON.parse(fs.readFileSync(stateFile, 'utf8'));
  const results = [];
  for (const [file, { before, after }] of Object.entries(state)) {
    if (exists(file)) {
      const now = String(tool.read(file).args ?? '');
      const next = now === after ? before : now.replace(new RegExp(`\\s*${DEBUG_FLAG}(?=\\s|$)`), '').trimStart();
      if (now !== next) tool.write(file, next);
      results.push({ file, status: '已还原' });
    }
    delete state[file];
    if (Object.keys(state).length) writeAtomic(stateFile, `${JSON.stringify(state, null, 2)}\n`);
    else fs.rmSync(stateFile, { force: true });
  }
  return results;
}

/** 开机脚本：不弹黑框。Windows 脚本宿主要带 BOM 的 UTF-16LE 才认得中文路径。 */
export function startupScript(node, args) {
  const command = [node, ...args].map((part) => `"${part}"`).join(' ').replace(/"/g, '""');
  return Buffer.from(`\uFEFFCreateObject("WScript.Shell").Run "${command}", 0, False\r\n`, 'utf16le');
}

/**
 * 从管理员终端（SSH 连进来的也算）直接起进程，后台会跟着带上管理员权限，用户自己开的普通窗口就连不上它。
 * 所以借计划任务绕一下：以这个用户的普通权限、在他登录着的桌面里跑一次开机用的那种脚本，跑完就把任务删掉。
 * 不用 schtasks.exe：它不能设“用电池时也跑”，笔记本拔了电源就起不来；命令也只收 261 个字。
 * @param script 开机脚本那样的 .vbs
 * @returns 这个终端本来就是普通权限时返回 false，什么都没做
 */
export function launchAsUser(script, { task, run = runPowerShell }) {
  return run([
    '$me = [Security.Principal.WindowsIdentity]::GetCurrent()',
    "if (-not ([Security.Principal.WindowsPrincipal]$me).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) { Write-Output 'plain'; exit 0 }",
    "$do = New-ScheduledTaskAction -Execute (Join-Path $env:SystemRoot 'System32\\wscript.exe') -Argument ('//B //Nologo \"' + $env:SUITE_VBS + '\"')",
    '$who = New-ScheduledTaskPrincipal -UserId $me.Name -LogonType Interactive -RunLevel Limited',
    '$how = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -Priority 5',
    'Register-ScheduledTask -TaskName $env:SUITE_TASK -Action $do -Principal $who -Settings $how -Force | Out-Null',
    // 267011 是“还没跑过”，267009 是“正在跑”。没人登录在桌面上时它一直不跑，等 6 秒就算了
    'try { Start-ScheduledTask -TaskName $env:SUITE_TASK; $end = (Get-Date).AddSeconds(6); do { Start-Sleep -Milliseconds 150; $code = (Get-ScheduledTaskInfo -TaskName $env:SUITE_TASK).LastTaskResult } while (($code -eq 267011 -or $code -eq 267009) -and (Get-Date) -lt $end) } finally { Unregister-ScheduledTask -TaskName $env:SUITE_TASK -Confirm:$false }',
    'if ($code -ne 0) { throw "Task result: $code" }',
    "Write-Output 'started'",
  ], { SUITE_VBS: script, SUITE_TASK: task }) === 'started';
}

/** 用 WMI 起进程，脱离当前终端；关掉终端窗口不会把后台一起带走。权限和当前终端一样。 */
export function launchDetached(node, args) {
  const command = [node, ...args].map((part) => `"${part}"`).join(' ');
  return Number(runPowerShell([
    '$si = New-CimInstance -ClassName Win32_ProcessStartup -Property @{ ShowWindow = [uint16]0 } -ClientOnly',
    '$r = Invoke-CimMethod -ClassName Win32_Process -MethodName Create -Arguments @{ CommandLine = $env:SUITE_CMD; ProcessStartupInformation = $si }',
    'if ($r.ReturnValue -ne 0) { throw "Create failed: $($r.ReturnValue)" }',
    'Write-Output $r.ProcessId',
  ], { SUITE_CMD: command }));
}

// 安装和卸载。装了什么、装在哪，卸载时逐样拿掉；不改 Orca 自己的任何文件。
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { STARTUP_BASENAME, TITLE } from '../identity.mjs';
import { askDaemon } from './control.mjs';
import { Look, lookPage, takeOff } from './look.mjs';
import { OrcaLink } from './orca-link.mjs';
import { buildCommon } from './scripts.mjs';
import { launchAsUser, launchDetached, patchShortcuts, restoreShortcuts, shortcutPaths, startupScript } from './windows.mjs';

const CLI = fileURLToPath(new URL('../../cli.mjs', import.meta.url));

export function daemonArgs({ orcaData, extra } = {}) {
  return [CLI, 'run', ...(orcaData ? ['--orca-data', orcaData] : []), ...(extra ? ['--extra', path.resolve(extra)] : [])];
}

function linuxDesktopEntry(node, args) {
  const quote = (text) => `"${text.replace(/[\\"`$]/g, '\\$&').replace(/%/g, '%%')}"`;
  return `[Desktop Entry]\nType=Application\nName=${TITLE.zh}\nExec=${[node, ...args].map(quote).join(' ')}\nX-GNOME-Autostart-enabled=true\nNoDisplay=true\n`;
}

/** @returns 没地方写是 false；连目录都是我们新建的是 'made'，卸载时连它一起删 */
export function writeStartup(file, { platform = process.platform, node = process.execPath, args }) {
  if (!file) return false;
  const made = fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, platform === 'win32' ? startupScript(node, args) : linuxDesktopEntry(node, args));
  return made ? 'made' : 'there';
}

/** 起后台的几种办法，从最好的开始。每个返回 false 或报错就是没起，换下一个。 */
function waysToLaunch(paths, args) {
  const bare = () => { spawn(process.execPath, args, { detached: true, stdio: 'ignore', windowsHide: true, cwd: path.dirname(CLI) }).unref(); };
  if (process.platform !== 'win32') return [bare];
  const asUser = () => {
    fs.writeFileSync(paths.launcher, startupScript(process.execPath, args));
    try { return launchAsUser(paths.launcher, { task: `${STARTUP_BASENAME}-once` }); } finally { fs.rmSync(paths.launcher, { force: true }); }
  };
  return [asUser, () => { launchDetached(process.execPath, args); }, bare]; // WMI 被禁用时退回普通起法
}

/** 起后台，等它应声。一种办法没起来就换下一种；同一时间只会有一个后台，多起了的自己会让开。 */
export async function startDaemon({ paths, ways, say, timeoutMs = 8000 }) {
  for (const [i, way] of ways.entries()) {
    let why = null;
    try { if (await way() === false) continue; } catch (error) { why = error; }
    for (const end = Date.now() + timeoutMs; !why && Date.now() < end; await wait(150)) {
      const status = await askDaemon(paths.control, { cmd: 'status' }).catch(() => null);
      if (status?.ok) return status;
    }
    // 头一种只有在管理员终端里才会真去起
    if (i === 0 && ways.length > 1) say('  没能用普通权限起后台，先用这个终端的权限起。要是普通窗口里跑命令说管不到它，重启一次电脑就好');
  }
  throw new Error(`后台没起来，看日志：${paths.log}`);
}

export async function stopDaemon(paths, { timeoutMs = 10_000, keep = false } = {}) {
  const reply = await askDaemon(paths.control, { cmd: 'stop', keep });
  if (!reply) return false;
  const until = Date.now() + timeoutMs;
  while (await askDaemon(paths.control, { cmd: 'status' }).catch(() => ({}))) {
    if (Date.now() > until) throw new Error(`后台没有按时停下（进程号 ${reply.pid}），请手动结束它再卸载`);
    await wait(100);
  }
  return true;
}

export async function install({ paths, args, startup = true, say, platform = process.platform }) {
  if (platform === 'win32') {
    fs.mkdirSync(paths.dir, { recursive: true });
    const done = patchShortcuts({ stateFile: paths.shortcuts, files: shortcutPaths() });
    for (const { file, status } of done) say(`  快捷方式 ${status}：${file}`);
    if (!done.length) say('  没找到 Orca 的快捷方式，需要自己带参数打开 Orca');
  }
  if (startup) {
    const wrote = writeStartup(paths.startup, { platform, args });
    if (wrote === 'made') fs.writeFileSync(paths.madeStartupDir, '');
    say(wrote ? `  开机启动：${paths.startup}` : '  这个系统还没做开机启动，重启电脑后要再装一次');
  }
  if (await stopDaemon(paths, { keep: true })) say('  已停掉正在跑的旧后台');
  return startDaemon({ paths, ways: waysToLaunch(paths, args), say });
}

/**
 * 把 Orca 的颜色换回用户原来的，拆掉配色插件。后台在就叫它做，不在就自己连一次。
 * @returns 该还的都还了没有。Orca 没开就还不了，这时账要留着，不能删。
 */
async function takeOffTheme({ paths, dataDir, say, log }) {
  if (!fs.existsSync(paths.look)) return true;
  let reply = await askDaemon(paths.control, { cmd: 'theme', on: false }, { timeoutMs: 40_000 }).catch(() => null);
  if (!reply?.ok) {
    const look = new Look({ file: paths.look });
    const link = new OrcaLink({ dataDir, scripts: buildCommon().scripts.filter((script) => script.kind === 'kernel'), log });
    try {
      await link.connect();
      const win = link.live()[0];
      reply = win ? await takeOff(look, lookPage(win), paths) : { ok: false, reason: '没有打开的窗口' };
      await link.teardown();
    } catch (error) {
      reply = { ok: false, reason: error.message };
    } finally {
      link.close();
    }
  }
  say(reply.ok ? '  Orca 的颜色换回你原来的，配色插件已拆' : `  Orca 的颜色还没换回来：${reply.reason}。打开 Orca 再跑一次 uninstall 就好，记着你原来主题的那份文件先留着：${paths.look}`);
  return reply.ok;
}

export async function uninstall({ paths, dataDir, keepSettings = false, say, log = () => {} }) {
  const clean = await takeOffTheme({ paths, dataDir, say, log });
  say(await stopDaemon(paths) ? '  后台已停' : '  后台没在跑');
  // 后台可能是被强行结束的，窗口里还留着；自己再连一次，确认干净。
  const link = new OrcaLink({ dataDir, scripts: [], log });
  try {
    await link.connect();
    say(`  检查过 ${await link.teardown()} 个窗口，已恢复原样`);
  } catch {
    say('  Orca 没开或没带调试端口，没有窗口要收拾');
  } finally {
    link.close();
  }
  for (const { file, status } of restoreShortcuts({ stateFile: paths.shortcuts })) say(`  快捷方式 ${status}：${file}`);
  if (paths.startup) fs.rmSync(paths.startup, { force: true });
  // 开机启动那个目录是我们建的、现在又空着，才一起删；原来就有的不动。
  if (paths.startup && fs.existsSync(paths.madeStartupDir)) try { fs.rmdirSync(path.dirname(paths.startup)); } catch {}
  if (keepSettings) {
    for (const file of [paths.log, paths.shortcuts, paths.quota, paths.pages, paths.madeStartupDir]) fs.rmSync(file, { force: true });
    say(`  设置留在 ${paths.dir}`);
  } else if (!clean) {
    // 别的都删，只留记着用户原来主题的那份：删了就再也还不回去。
    for (const name of fs.readdirSync(paths.dir)) if (path.join(paths.dir, name) !== paths.look) fs.rmSync(path.join(paths.dir, name), { recursive: true, force: true });
  } else {
    fs.rmSync(paths.dir, { recursive: true, force: true });
  }
  say('  开机启动和自己的文件已删');
  return clean;
}

#!/usr/bin/env node
// 命令行入口。每个命令做什么，见 usage()。
import fs from 'node:fs';
import { SLUG, TITLE as TITLES, VERSION } from './src/identity.mjs';
import { orcaDataDir, suitePaths } from './src/daemon/paths.mjs';
import { askDaemon } from './src/daemon/control.mjs';
import { createLog } from './src/daemon/log.mjs';
import { SettingsStore } from './src/daemon/settings.mjs';
import { readLegacySettings } from './src/daemon/legacy.mjs';
import { OrcaLink, readDebugPort } from './src/daemon/orca-link.mjs';
import { buildCommon, listSkins, loadSkin, sizes } from './src/daemon/scripts.mjs';
import { Daemon, SkinShelf } from './src/daemon/daemon.mjs';
import { writeAtomic } from './src/daemon/files.mjs';
import { daemonArgs, install, stopDaemon, uninstall } from './src/daemon/install.mjs';
import { fetchUserQuota } from './src/daemon/quota.mjs';
import { DEBUG_FLAG } from './src/daemon/windows.mjs';

const TITLE = TITLES.zh;

function usage() {
  return `${TITLE} ${VERSION}

  node cli.mjs install [--import 旧版目录] [--no-startup]   安装：后台、开机启动；Windows 上还会给 Orca 快捷方式加调试端口
  node cli.mjs uninstall [--keep-settings]                 卸载：窗口、快捷方式、开机启动、自己的文件都还原
  node cli.mjs check                                       自检：逐个锚点说还在不在、不在会怎样
  node cli.mjs once                                        只注入一次：不留后台，刷新窗口就没了
  node cli.mjs status                                      后台在不在跑、连没连上
  node cli.mjs skin [名字]                                 换皮肤；不写名字就列出有哪些、哪套挂不上
  node cli.mjs set <项> <值>                               改一项设置，例如 set enabled false
  node cli.mjs theme [on|off]                              Orca 自己的颜色和终端配色跟着皮肤换；on 会装一个 Orca 插件，先问过你
  node cli.mjs quota-url <网址|off>                        自己的额度接口，当作直接实测的来源
  node cli.mjs stop                                        停后台，窗口恢复原样
  node cli.mjs size                                        注入的代码有多大
  node cli.mjs run                                         在前台跑后台程序（开机启动用的就是它）

  都可以加 --orca-data <目录>，指定 Orca 的用户目录。
  install、run、once、size 可以加 --extra <目录>，那里的 parts/ 和 skins/ 也算进来，试做时用。`;
}

function parse(argv) {
  const flags = {};
  const words = [];
  for (let i = 0; i < argv.length; i += 1) {
    const name = /^--([a-z-]+)$/.exec(argv[i])?.[1];
    if (!name) words.push(argv[i]);
    else if (['orca-data', 'import', 'extra'].includes(name)) {
      flags[name] = argv[i += 1];
      if (!flags[name]) throw new Error(`--${name} 后面要跟一个路径`);
    } else if (['no-startup', 'keep-settings', 'json', 'help', 'yes'].includes(name)) flags[name] = true;
    else throw new Error(`不认识 --${name}`);
  }
  return { command: words[0] ?? 'help', words: words.slice(1), flags };
}

function launchHint() {
  if (process.platform === 'win32') return `"%LOCALAPPDATA%\\Programs\\orca\\Orca.exe" ${DEBUG_FLAG}`;
  if (process.platform === 'darwin') return `open -a Orca --args ${DEBUG_FLAG}`;
  return `orca-ide ${DEBUG_FLAG}`;
}

function loadSettings(paths, from) {
  const store = new SettingsStore(paths);
  const { from: source } = store.load({ importLegacy: () => readLegacySettings({ from }) });
  return { store, source };
}

/** 问一句，只有明确说要才算要。不是在终端里敲的就没法问，当作没同意。 */
async function agree(question) {
  if (!process.stdin.isTTY) return false;
  const { createInterface } = await import('node:readline/promises');
  const io = createInterface({ input: process.stdin, output: process.stdout });
  const answer = await io.question(question);
  io.close();
  return /^(y|yes|要|好|是)$/i.test(answer.trim());
}

/** 装或拆配色插件。插件是要跑代码的，Orca 规定得有人看过权限点头；这里把 Orca 给的说明原样念出来再问。 */
async function theme({ paths, on, yes, say }) {
  const ask = (message) => askDaemon(paths.control, { cmd: 'theme', on, ...message }, { timeoutMs: 40_000 });
  let reply = await ask({});
  if (reply?.approval) {
    const { name, grants, approvalFingerprint } = reply.approval;
    say(`要让 Orca 的颜色跟着皮肤换，得装一个 Orca 插件“${name}”。Orca 说它能做的是：`);
    say(`  ${grants?.executionDescription ?? ''}`);
    for (const item of grants?.capabilities ?? []) say(`  ${item.kind}：${item.description}`);
    say(`它的全部代码在 ${paths.plugin}，只有几行：把皮肤的颜色交给 Orca，别的不做。`);
    if (!yes && !await agree('装吗？[y/N] ')) {
      say('没装。想装的时候再跑 theme on，不想被问就加 --yes。');
      return 1;
    }
    reply = await ask({ approval: approvalFingerprint });
  }
  if (!reply) throw new Error('后台没在跑，先 install');
  if (!reply.ok) { say(reply.reason); return 1; }
  if (!on) say(reply.changed ? 'Orca 的颜色换回你原来的了，插件也拆了' : '插件拆了，Orca 的颜色本来就是你自己的');
  else say(reply.theme ? '好了，Orca 的颜色跟着皮肤换' : '装好了。现在这套皮肤没有配 Orca 的颜色，换到有的那套就会跟着变');
  return 0;
}

const MARK = { true: '✓', false: '✗', null: '–' };
const STREAM_MS = 15_000; // 会话流最多等这么久：远端主机、线路慢的，要好几秒才接得上

/** 看一遍；会话流还在接就过一会儿再看，接上了或者等到头了才算数。 */
async function settled(look) {
  for (const end = Date.now() + STREAM_MS; ;) {
    const windows = await look();
    if (!windows?.some((rows) => rows?.some((row) => row.pending)) || Date.now() >= end) return windows;
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
}

async function check({ paths, dataDir, say }) {
  let windows = await settled(async () => (await askDaemon(paths.control, { cmd: 'check' }))?.windows);
  let note = '后台在跑';
  if (!windows) {
    note = '后台没在跑，临时连上去看一眼，看完就撤';
    const { scripts } = buildCommon();
    const link = new OrcaLink({ dataDir, scripts: scripts.filter((script) => script.kind === 'kernel'), log: say });
    try {
      await link.connect();
      windows = await settled(() => Promise.all(link.live().map((win) => win.call('check'))));
      await link.teardown();
    } finally {
      link.close();
    }
  }
  say(`${note}；窗口 ${windows.length} 个`);
  let bad = 0;
  let late = 0;
  windows.forEach((rows, i) => {
    say(`\n窗口 ${i + 1}`);
    for (const row of rows ?? []) {
      const slow = row.ok === false && row.pending;
      say(`  ${MARK[row.ok]} ${row.use}${row.note ? `（${slow ? `等了 ${STREAM_MS / 1000} 秒，` : ''}${row.note}）` : ''}`);
      if (row.ok !== false) continue;
      if (slow) late += 1; else bad += 1;
      say(`      ${slow ? '接不上时' : '不在了'}：${row.miss}`);
    }
  });
  if (late) say('\n会话流等到头也没接上。先看那台主机连着没有、线路通不通，再查一次；一直这样才是接口变了');
  if (bad) say(`\n有 ${bad} 处对不上，多半是 Orca 升级了，改 src/page/adapter/anchors.js`);
  if (!bad && !late) say('\n能查的都对得上');
  return bad || late ? 1 : 0;
}

async function main() {
  const { command, words, flags } = parse(process.argv.slice(2));
  const say = (text) => console.log(text);
  const paths = suitePaths();
  const dataDir = orcaDataDir({ orcaData: flags['orca-data'] });
  if (typeof WebSocket !== 'function') throw new Error(`需要 Node.js 22 或更新，现在是 ${process.version}`);

  switch (flags.help ? 'help' : command) {
    case 'install': {
      const { source } = loadSettings(paths, flags.import);
      say(`安装 ${TITLE}`);
      if (source === 'legacy') say('  已从旧版带来语言、动静和总开关，旧文件没动');
      await install({ paths, args: daemonArgs({ orcaData: flags['orca-data'], extra: flags.extra }), startup: !flags['no-startup'], say });
      if (!fs.existsSync(paths.look)) say('  Orca 自己的颜色没动。想让它也跟着皮肤换：node cli.mjs theme on');
      say(readDebugPort(dataDir) ? '装好了，Orca 窗口里马上就有' : `装好了。Orca 还没带调试端口：完全退出它，再从快捷方式打开，或者用 ${launchHint()}`);
      return 0;
    }
    case 'uninstall':
      say(`卸载 ${TITLE}`);
      return await uninstall({ paths, dataDir, keepSettings: flags['keep-settings'], say }) ? 0 : 1;
    case 'check': return check({ paths, dataDir, say });
    case 'once': {
      if (await askDaemon(paths.control, { cmd: 'status' })) throw new Error('后台已经在跑了，不用再单独注入');
      const common = buildCommon({ extra: flags.extra });
      common.errors.forEach(say);
      const settings = new SettingsStore(paths).peek(); // 不落盘
      const shelf = new SkinShelf({ extra: flags.extra });
      const skin = shelf.pick(settings.skin);
      const link = new OrcaLink({ dataDir, scripts: common.scripts, log: say });
      try {
        await link.connect();
        await link.broadcast('receive', { settings });
        if (skin) {
          for (const win of link.live()) {
            const result = await win.useSkin(skin, say);
            if (!result?.ok) say(`皮肤 ${skin.id} 挂不上：${result?.error}`);
            shelf.note(skin, result?.error ?? null);
          }
        }
        await link.broadcast('receive', { skins: shelf.catalog(skin) });
        await Promise.all(link.live().map((win) => win.trailing)); // 不急的素材也送完再断开
        const count = link.live().length;
        say(count ? `已注入 ${count} 个窗口；刷新窗口或 uninstall 就没了` : '没找到 Orca 窗口');
        return count ? 0 : 1;
      } finally {
        link.close();
      }
    }
    case 'skin': {
      const status = await askDaemon(paths.control, { cmd: 'status' });
      const shelf = new SkinShelf({ extra: flags.extra });
      if (!words[0]) {
        const catalog = status?.skins ?? shelf.catalog(shelf.pick(new SettingsStore(paths).peek().skin));
        for (const { id, name, error } of catalog.list) say(`${id === catalog.current ? '●' : '○'} ${id}  ${name.zh} ${name.en}${error ? `  挂不上：${error}` : ''}`);
        return 0;
      }
      if (!status && !listSkins({ extra: flags.extra }).some((item) => item.id === words[0])) throw new Error(`没有叫 ${words[0]} 的皮肤`);
      const reply = await askDaemon(paths.control, { cmd: 'set', key: 'skin', value: words[0] }, { timeoutMs: 30_000 }) ?? loadSettings(paths).store.set('skin', words[0]);
      say(reply.ok ? reply.warning ?? `已换成 ${words[0]}` : reply.reason);
      return reply.ok && !reply.warning ? 0 : 1;
    }
    case 'theme': {
      if (!words[0]) {
        const status = await askDaemon(paths.control, { cmd: 'status' });
        say(!status ? '后台没在跑' : status.theme?.plugin ? `开着，${status.theme.wearing ? 'Orca 现在穿着皮肤那套颜色' : '现在这套皮肤没有配 Orca 的颜色'}` : '没开。Orca 的颜色是你自己的');
        return status ? 0 : 1;
      }
      if (!['on', 'off'].includes(words[0])) throw new Error('后面写 on 或 off');
      return theme({ paths, on: words[0] === 'on', yes: flags.yes, say });
    }
    case 'quota-url': {
      if (!words[0]) throw new Error('后面写网址，或者 off');
      if (words[0] === 'off') fs.rmSync(paths.sources, { force: true });
      else {
        const rows = await fetchUserQuota(words[0]);
        if (!rows.length) throw new Error('这个接口里没读到额度，格式见 README.md');
        loadSettings(paths); // 顺带把目录建好
        writeAtomic(paths.sources, `${JSON.stringify({ quotaUrl: words[0] }, null, 2)}\n`);
        say(`读到 ${rows.map((row) => `${row.provider}${row.balance ? '（余额）' : ''}`).join('、')}`);
      }
      await askDaemon(paths.control, { cmd: 'sources' });
      return 0;
    }
    case 'status': {
      const status = await askDaemon(paths.control, { cmd: 'status' });
      if (flags.json) say(JSON.stringify(status, null, 2));
      else say(status ? `后台在跑（进程号 ${status.pid}，${status.state === 'connected' ? `连着 ${status.windows.length} 个窗口` : '在等 Orca'}）` : '后台没在跑');
      return status ? 0 : 1;
    }
    case 'stats': say(JSON.stringify(await askDaemon(paths.control, { cmd: 'stats' }), null, 2)); return 0;
    case 'set': {
      const [key, text] = words;
      let value = text;
      try { value = JSON.parse(text); } catch {}
      const reply = await askDaemon(paths.control, { cmd: 'set', key, value }) ?? loadSettings(paths).store.set(key, value);
      say(reply.ok ? `已改 ${key}` : reply.reason);
      return reply.ok ? 0 : 1;
    }
    case 'stop': say(await stopDaemon(paths) ? '后台已停，窗口已恢复原样' : '后台没在跑'); return 0;
    case 'size': {
      const kb = (bytes) => `${(bytes / 1000).toFixed(1).padStart(7)} KB`;
      const sum = (list) => list.reduce((total, item) => total + item.bytes, 0);
      const common = buildCommon({ extra: flags.extra });
      const base = sizes(common.scripts);
      for (const { name, bytes } of base) say(`${kb(bytes)}  ${name}`);
      say(`${kb(sum(base))}  公共代码合计`);
      let bad = common.errors.length;
      common.errors.forEach(say);
      for (const entry of listSkins({ extra: flags.extra })) {
        const skin = loadSkin(entry, { commonBytes: sum(base) });
        const code = sum(sizes(skin.scripts));
        say(`\n皮肤 ${skin.id}（${skin.name.zh}）：代码 ${kb(code).trim()}，连公共的 ${kb(sum(base) + code).trim()}；素材 ${kb(sum(skin.assets)).trim()}`);
        for (const text of [skin.error, ...skin.notes].filter(Boolean)) { bad += 1; say(`  ${text}`); }
      }
      return bad ? 1 : 0;
    }
    case 'run': {
      const log = createLog(paths.log, { echo: process.stdout.isTTY });
      const common = buildCommon({ extra: flags.extra });
      common.errors.forEach(log);
      const { store, source } = loadSettings(paths, flags.import);
      if (source === 'backup') log('设置文件坏了，用了上一次的备份');
      const daemon = new Daemon({ paths, dataDir, common, extra: flags.extra, settings: store, log });
      for (const name of ['SIGINT', 'SIGTERM']) process.on(name, () => daemon.stop());
      if (!await daemon.run()) { console.error(`${SLUG} 的后台已经在跑了`); return 1; }
      process.exit(0);
    }
    default: say(usage()); return command === 'help' ? 0 : 1;
  }
}

main().then((code) => { process.exitCode = code; }, (error) => {
  console.error(`出错：${error.message}`);
  process.exitCode = 1;
});

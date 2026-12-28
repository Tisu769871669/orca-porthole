import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { execFileSync, spawn } from 'node:child_process';
import { setTimeout as wait } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { SLUG, TITLE, VERSION } from '../../src/identity.mjs';
import { bundle, dropComments } from '../../src/daemon/bundle.mjs';
import { LIMITS, buildCommon, listSkins, loadSkin, sizes } from '../../src/daemon/scripts.mjs';
import { SkinShelf } from '../../src/daemon/daemon.mjs';
import { createQuotaLedger } from '../../src/daemon/quota.mjs';
import { DONE_MS, LEAVE_MS, START_MS, createRoster } from '../../src/daemon/roster.mjs';
import { accountTag, agentRows, createCollector, quotaRows } from '../../src/page/adapter/collect.js';
import { scrub } from '../../src/daemon/log.mjs';
import { askDaemon, serveControl } from '../../src/daemon/control.mjs';
import { OrcaLink, isOrcaWindow } from '../../src/daemon/orca-link.mjs';
import { suitePaths } from '../../src/daemon/paths.mjs';
import { cliCandidates } from '../../src/daemon/orca-cli.mjs';
import { DEBUG_FLAG, launchAsUser, patchShortcuts, restoreShortcuts, shortcutPaths, startupScript } from '../../src/daemon/windows.mjs';
import { installDirFromStartup } from '../../src/daemon/legacy.mjs';
import { startDaemon, stopDaemon, writeStartup } from '../../src/daemon/install.mjs';
import { defaultSettings } from '../../src/shared/settings-schema.mjs';
import settingsPart from '../../src/parts/settings.js';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));

test('包版本与运行时版本一致', () => {
  const pkg = JSON.parse(fs.readFileSync(new URL('../../package.json', import.meta.url), 'utf8'));
  assert.equal(pkg.version, VERSION);
});

function room(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'suite-daemon-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

const total = (list) => list.reduce((sum, item) => sum + item.bytes, 0);

test('公共代码不超过 0.2 MB，给皮肤留足 0.4 MB', () => {
  const { scripts, errors } = buildCommon();
  assert.deepEqual(errors, []);
  assert.ok(total(sizes(scripts)) < 200_000, `${total(sizes(scripts))}`);
  assert.equal(LIMITS.code, 600_000);
  assert.equal(LIMITS.assets, 1_500_000);
});

test('皮肤：只读当前这套；改了内容版本号就变；坏的说得出原因', (t) => {
  const extra = room(t);
  const make = (id, files) => { for (const [name, body] of Object.entries(files)) { const file = path.join(extra, 'skins', id, name); fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, body); } };
  const seeds = 'export default { skies: {} };\n';
  make('one', { 'skin.json': '{"name":{"zh":"一"},"order":-2}', 'skin.js': seeds, 'draw/line.js': "export default { slot: 'frame', mount() {} };\n", 'assets/a.png': 'x', 'assets/b.bin': Buffer.from([0, 255, 128]) });
  make('two', { 'skin.json': '{"order":-1}', 'skin.js': seeds });
  make('fat', { 'skin.json': '{}', 'skin.js': seeds, 'assets/big.png': Buffer.alloc(1_500_001) });
  make('heavy', { 'skin.json': '{}', 'skin.js': `${seeds}const fat = '${'x'.repeat(600_000)}';\n` });
  make('odd', { 'skin.json': '{}', 'skin.js': seeds, 'assets/a.exe': 'x' });
  make('hollow', { 'skin.json': '{}' });
  make('half', { 'skin.json': '{}', 'skin.js': seeds, 'draw/good.js': 'export default { slot: 0 };\n', 'draw/bad.js': "export * from './x.js';\n" });
  make('没有清单', { 'skin.js': seeds });
  const list = listSkins({ extra });
  assert.deepEqual(list.slice(0, 2).map((item) => [item.id, item.name]), [['one', { zh: '一', en: 'one' }], ['two', { zh: 'two', en: 'two' }]]);
  assert.ok(!list.some((item) => item.id === '没有清单'));
  const load = (id) => loadSkin(list.find((item) => item.id === id));
  const one = load('one');
  assert.equal(one.error, null);
  assert.deepEqual(one.scripts.map((script) => script.kind), ['skin', 'draw']);
  assert.ok(!one.scripts.some((script) => script.source.includes('two')), '别的皮肤不进页面');
  assert.equal(load('one').build, one.build);
  make('one', { 'assets/a.png': 'y' });
  assert.notEqual(load('one').build, one.build);
  assert.match(load('fat').error, /素材 1500 KB，超过/);
  assert.match(load('heavy').error, /超过 600 KB/);
  assert.match(load('odd').error, /a\.exe/);
  assert.match(load('hollow').error, /skin\.js/);
  assert.deepEqual([load('half').error, load('half').scripts.length, load('half').notes.length], [null, 2, 1], '一个画法写坏不连累整套');
  const shelf = new SkinShelf({ extra });
  assert.equal(shelf.pick(null).id, 'one', '没选过用第一套');
  assert.equal(shelf.pick('已经删掉的').id, 'one');
  const fat = shelf.pick('fat');
  assert.match(shelf.catalog(fat).error, /素材/);
  assert.equal(shelf.catalog(fat).list.find((item) => item.id === 'one').error, null);
});

test('没换成的只记到换成为止；真挂不上的一直记着，设置里说的是人话', (t) => {
  const extra = room(t);
  for (const id of ['far', 'bad', 'good']) {
    fs.mkdirSync(path.join(extra, 'skins', id), { recursive: true });
    fs.writeFileSync(path.join(extra, 'skins', id, 'skin.json'), '{"order":-1}');
    fs.writeFileSync(path.join(extra, 'skins', id, 'skin.js'), 'export default { skies: {} };\n');
  }
  const shelf = new SkinShelf({ extra });
  const [far, bad, good] = ['far', 'bad', 'good'].map((id) => shelf.pick(id));
  const raw = () => Object.fromEntries(shelf.catalog(good).list.filter((item) => ['far', 'bad', 'good'].includes(item.id)).map((item) => [item.id, item.error]));
  const shown = () => settingsPart.view({ settings: defaultSettings(), saved: { ok: true }, skins: shelf.catalog(good), sky: { from: 'day', to: 'day', mix: 0 }, panel: 'settings', language: 'zh' }, { t: (zh) => zh, mine: settingsPart.start })
    .skins.filter((item) => item.error).map((item) => [item.id, item.error]).sort();
  shelf.note(bad, '部件一个都画不出来（mount：x is not defined）', false);
  shelf.note(far, '页面太忙，等了很久还没换上', true);
  assert.deepEqual(shown(), [['bad', '这套现在用不了'], ['far', '没换成，再点一次试试']]);
  shelf.note(good, null);
  assert.deepEqual(shown(), [['bad', '这套现在用不了']], '换成了别的，“再点一次”就不提了');
  assert.deepEqual(raw(), { far: null, bad: '部件一个都画不出来（mount：x is not defined）', good: null }, '日志和命令行要的原始原因还在');
  shelf.note(bad, null);
  assert.deepEqual(shown(), [], '修好了、换上了，也不提了');
});

test('打包器：不认识的写法直接报错，不会打出错的东西', (t) => {
  const dir = room(t);
  const write = (name, text) => { fs.writeFileSync(path.join(dir, name), text); return path.join(dir, name); };
  write('b.js', "export const two = 2;\nexport function add(a) { return a + two; }\n");
  const run = (file) => { const out = {}; new Function('out', bundle(file, { url: 'x', run: 'out.value = $main.default;' }))(out); return out.value; };
  assert.equal(run(write('a.js', "import { add, two as t } from './b.js';\nexport default add(t) + t;\n")), 6);
  for (const bad of ["export * from './b.js';", "import * as b from './b.js';", 'export let x = 1;', "import './b.js';", "export { two } from './b.js';"]) {
    assert.throws(() => bundle(write('bad.js', `${bad}\n`), { url: 'x', run: '' }), /不认识/, bad);
  }
  write('c.js', "import { d } from './d.js';\nexport const c = d;\n");
  assert.throws(() => bundle(write('d.js', "import { c } from './c.js';\nexport const d = c;\n"), { url: 'x', run: '' }), /循环引用/);
});

test('设置里只列正式的皮肤：占位和测试用的都要带 --extra 才有', () => {
  assert.deepEqual(listSkins().map(({ id }) => id).filter((id) => ['plain', 'ink', 'paper'].includes(id)), []);
  assert.ok(listSkins({ extra: path.join(ROOT, 'test', 'bench') }).some(({ id }) => id === 'plain'));
});

test('打包时去掉注释：行数不变，代码和字符串里的不碰', () => {
  const lines = ['// 开头', 'const a = 1; // 行尾的也去', '  /** 一段', '   * 说明 */', "const url = 'http://x';", 'const css = `', '  // 样式里的不碰', '  a { b: c } // 样式里行尾的也不碰', '`;', '  // 又在外面了', '/* 一行 */', '/* 头 */ const b = 2;',
    "const c = 'x // 字符串里的';", 'const d = `y // 反引号里的`; // 外面的', "const e = 3; // 带'引号'的拿不准，留着", 'const f = `开头 // 还在里面', '收尾`; // 出来了'];
  const want = [...lines];
  for (const i of [0, 2, 3, 9, 10]) want[i] = '';
  want[1] = 'const a = 1;';
  want[13] = 'const d = `y // 反引号里的`;';
  want[16] = '收尾`;';
  assert.deepEqual(dropComments(lines.join('\n')).split('\n'), want);
});

test('名字只有一个出处：换掉那两行，全套跟着变', (t) => {
  // 代码里除了 identity.mjs，不许再写这个名字。
  const files = ['cli.mjs', ...['src', 'test'].flatMap((dir) =>
    fs.readdirSync(path.join(ROOT, dir), { recursive: true }).map((name) => path.join(dir, name)))];
  const guilty = files.filter((file) => /\.(m?js|cjs|json)$/.test(file) && file !== path.join('src', 'identity.mjs') && fs.statSync(path.join(ROOT, file)).isFile() && [SLUG, TITLE.zh, TITLE.en].some((name) => fs.readFileSync(path.join(ROOT, file), 'utf8').includes(name)));
  assert.deepEqual(guilty, []);
  // 真的改一次名，看看路径、脚本里还有没有旧名字。
  const copy = room(t);
  fs.cpSync(path.join(ROOT, 'src'), path.join(copy, 'src'), { recursive: true });
  fs.writeFileSync(path.join(copy, 'package.json'), '{"type":"module"}');
  const identity = path.join(copy, 'src', 'identity.mjs');
  fs.writeFileSync(identity, fs.readFileSync(identity, 'utf8').replaceAll(SLUG, 'chen-xian').replaceAll(TITLE.zh, '晨线').replaceAll(TITLE.en, 'Dawn'));
  const text = execFileSync(process.execPath, ['--input-type=module', '-e', `
    const { suitePaths } = await import('./src/daemon/paths.mjs');
    const { buildCommon, listSkins, loadSkin } = await import('./src/daemon/scripts.mjs');
    console.log(JSON.stringify([suitePaths({ platform: 'win32', env: { APPDATA: 'C:\\\\R' }, home: 'C:\\\\U' }), suitePaths({ platform: 'linux', env: {}, home: '/h' }), buildCommon(), listSkins().map((item) => loadSkin(item))]));`], { cwd: copy, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }); // 正式皮肤带着素材，好几 MB
  assert.ok(![SLUG, TITLE.zh, TITLE.en].some((name) => text.includes(name)));
  assert.ok(text.includes('chen-xian-daemon.vbs') && text.includes(`const SLUG = 'chen-xian'`));
});

test('邮箱、账号、提示词、令牌都到不了部件手里', () => {
  const secret = 'boss@example.com';
  const worktrees = [{ displayName: '项目', path: `/home/${secret}`, preview: secret, agents: [
    { orcaSessionId: 's1', agentType: 'claude', state: 'working', stateStartedAt: 5, prompt: secret, lastAssistantMessage: secret, toolInput: 'sk-abcdef123456', conversationName: `给 ${secret} 回信` },
    { paneKey: 't:1', agentType: 'codex', state: 'blocked', stateStartedAt: 6, mainAgent: { state: 'blocked' } },
  ] }];
  const window = { usedPercent: 33.333, windowMinutes: 300, resetsAt: 99, resetDescription: secret };
  const limits = {
    claude: { provider: 'claude', status: 'ok', updatedAt: 1, session: window, weekly: null, error: secret, planType: 'max', usageMetadata: { account: { id: 'acc-1', email: secret } } },
    antigravity: { provider: 'antigravity', status: 'error', updatedAt: 1, session: null, weekly: null, buckets: [{ ...window, name: 'gemini-weekly', group: 'g' }] },
    codex: null, antigravityAccounts: [{ email: secret }],
  };
  const collected = { agents: agentRows(worktrees, 'local'), quota: quotaRows(limits, 'local') };
  assert.ok(!JSON.stringify(collected.quota).includes(secret), '离开页面之前额度里就不该有邮箱');
  const { table: agents } = createRoster().step(collected.agents, 1000);
  const ledger = createQuotaLedger({ now: () => 50 });
  ledger.take(collected.quota);
  const quota = ledger.view();
  for (const word of [secret, 'example.com', 'sk-abcdef', 'acc-1', '/home/', accountTag(limits.claude)]) assert.ok(!JSON.stringify([agents, quota]).includes(word), word);
  assert.ok(accountTag(limits.claude).length > 5);
  assert.equal(accountTag({}), '');
  assert.equal(agents.working, 1);
  assert.equal(agents.waiting, 1);
  assert.equal(agents.list[0].state, 'wait', '等你的排最前');
  assert.deepEqual(quota.list.map((item) => [item.provider, item.windows[0].used]), [['claude', 33.3]]);
  assert.match(agents.list.find((item) => item.state !== 'wait').title, /\[邮箱\]/);
});

test('agent 名单：刚开工 → 忙 → 等人 → 做完 → 离开', () => {
  const roster = createRoster();
  let now = 1_000_000;
  const row = (id, state, extra = {}) => ({ id, state, since: now, ...extra });
  const step = (rows, ms = 0) => { now += ms; const { table, nextAt } = roster.step(rows, now); return { states: Object.fromEntries(table.list.map((item) => [item.id, item.state])), table, nextAt }; };
  // 第一张快照：早就在干活的不冒头，早就做完的不出现。
  assert.deepEqual(step([row('老', 'working', { since: 0 }), row('旧', 'done', { outcome: 'success' })]).states, { 老: 'work' });
  const started = step([row('老', 'working'), row('新', 'working')], 5000);
  assert.deepEqual(started.states, { 新: 'start', 老: 'work' });
  assert.equal(started.nextAt, now + START_MS);
  assert.equal(started.table.working, 2);
  assert.deepEqual(step(null, START_MS).states, { 老: 'work', 新: 'work' }, '没有新快照，到点自己变');
  const waiting = step([row('老', 'blocked'), row('新', 'working')], 1000);
  assert.deepEqual([waiting.states.老, waiting.table.waiting, waiting.table.working], ['wait', 1, 1]);
  assert.equal(step([row('老', 'working'), row('新', 'working')], 1000).states.老, 'work', '批准以后接着忙，不再冒头');
  const done = step([row('老', 'done', { outcome: 'failure' }), row('新', 'done', { outcome: 'interruption' })], 1000);
  assert.deepEqual(done.states, { 老: 'done', 新: 'leave' }, '自己按停的不庆祝');
  assert.equal(done.table.list.find((item) => item.id === '老').outcome, 'failure');
  assert.deepEqual(step(null, DONE_MS).states, { 老: 'leave' });
  assert.deepEqual(step(null, LEAVE_MS).states, {});
  assert.deepEqual(step([row('老', 'done', { outcome: 'success' })], 1000).states, {}, '不会因为还挂在列表里又冒出来');
  assert.equal(step([row('老', 'working')], 1000).states.老, 'start', '再开工就再冒头');
  assert.deepEqual(step([], 1000).states, { 老: 'leave' }, '会话关了也要离开');
  assert.equal(step([], LEAVE_MS).nextAt, null);
});

test('有几个给几个，不替部件截断；怪数据不认', () => {
  const rows = Array.from({ length: 30 }, (_, i) => ({ id: `a${i}`, state: 'working', since: i }));
  assert.equal(createRoster().step([...rows, { state: 'working' }, null, { id: 'x', state: '怪状态' }], 1e6).table.list.length, 30);
});

test('日志不留令牌、邮箱和网址', () => {
  const text = scrub(new Error('Authorization: Bearer abc.def\n第二行'));
  assert.ok(!text.includes('abc') && !text.includes('第二行'));
  assert.equal(scrub('x token=abc123 y a@b.com ws://127.0.0.1:1/x ghp_abc'), 'x token=[已隐藏] y [邮箱] [网址] [已隐藏]');
});

test('控制通道：同一时间只有一个后台', { skip: process.platform === 'win32' }, async (t) => {
  const dir = room(t);
  const address = path.join(dir, 'c.sock');
  assert.equal(await askDaemon(address, { cmd: 'status' }), null);
  const server = await serveControl(address, async (message) => ({ ok: true, echo: message.cmd }));
  assert.deepEqual(await askDaemon(address, { cmd: 'status' }), { ok: true, echo: 'status' });
  assert.equal(await serveControl(address, () => {}), null, '第二个后台应该让开');
  await new Promise((resolve) => server.close(resolve));
});

test('控制通道：后台被强行杀掉留下的套接字文件不挡路', { skip: process.platform === 'win32' }, async (t) => {
  const address = path.join(room(t), 'c.sock');
  try { execFileSync(process.execPath, ['-e', `require('net').createServer().listen(${JSON.stringify(address)}, () => process.kill(process.pid, 'SIGKILL'))`], { stdio: 'ignore' }); } catch {}
  assert.ok(fs.existsSync(address));
  const server = await serveControl(address, () => ({ ok: true }));
  assert.ok(server);
  await new Promise((resolve) => server.close(resolve));
});

test('只认 Orca 自己的三种窗口', () => {
  const page = (url, type = 'page') => isOrcaWindow({ type, url });
  assert.ok(page('file:///C:/Users/x/AppData/Local/Programs/orca/resources/app.asar/out/renderer/index.html?a=1'));
  assert.ok(page('file:///opt/Orca/resources/app.asar/out/renderer/popout.html#x'));
  for (const url of ['https://example.com/out/renderer/index.html', 'file://host/out/renderer/index.html', 'file:///out/renderer/other.html', 'devtools://x/out/renderer/index.html', '不是网址']) assert.ok(!page(url), url);
  assert.ok(!page('file:///a/out/renderer/index.html', 'webview'));
});

test('Windows 快捷方式：先记后改，能原样还原，别人后来加的参数不动', (t) => {
  const stateFile = path.join(room(t), 'shortcuts.json');
  const links = new Map([['A', '--foo "b c"'], ['B', ''], ['C', '--remote-debugging-port=9222']]);
  const order = [];
  const tool = {
    read: (file) => ({ args: links.get(file) }),
    write: (file, args) => { order.push([file, fs.existsSync(stateFile) && JSON.parse(fs.readFileSync(stateFile))[file]?.before]); links.set(file, args); },
  };
  const exists = (file) => links.has(file) || fs.existsSync(file);
  const patch = () => patchShortcuts({ stateFile, files: ['A', 'B', 'C', '没有'], tool, exists });
  assert.deepEqual(patch().map((item) => item.status), ['已加上', '已加上', '本来就有']);
  assert.deepEqual(order, [['A', '--foo "b c"'], ['B', '']], '改之前原样已经存好');
  assert.equal(links.get('A'), `--foo "b c" ${DEBUG_FLAG}`);
  assert.deepEqual(patch().map((item) => item.status), ['已加过', '已加过', '本来就有'], '重装不会叠加');
  links.set('B', `${DEBUG_FLAG} --user-added`);
  restoreShortcuts({ stateFile, tool, exists });
  assert.deepEqual([...links], [['A', '--foo "b c"'], ['B', '--user-added'], ['C', '--remote-debugging-port=9222']]);
  assert.ok(!fs.existsSync(stateFile));
  assert.deepEqual(restoreShortcuts({ stateFile, tool, exists }), []);
});

test('Windows 开机脚本：带 BOM 的 UTF-16LE，引号双写，中文路径不坏', () => {
  const script = startupScript('C:\\Program Files\\nodejs\\node.exe', ['D:\\某 目录\\cli.mjs', 'run']);
  assert.deepEqual([script[0], script[1]], [0xff, 0xfe]);
  assert.equal(script.toString('utf16le', 2), 'CreateObject("WScript.Shell").Run """C:\\Program Files\\nodejs\\node.exe"" ""D:\\某 目录\\cli.mjs"" ""run""", 0, False\r\n');
  assert.equal(installDirFromStartup(script), null, '不会把自己当成旧版');
  assert.ok(shortcutPaths({ env: { APPDATA: 'C:\\R', OneDrive: 'C:\\O' }, home: 'C:\\U' }).includes('C:\\O\\桌面\\Orca.lnk'));
  assert.equal(cliCandidates({ platform: 'win32', env: { LOCALAPPDATA: 'C:\\L', Path: 'C:\\bin' }, home: 'C:\\U' })[0], 'C:\\L\\Programs\\orca\\resources\\bin\\orca.exe');
});

test('Windows 从管理员终端装：后台用普通权限起，任务跑完就删；本来就是普通终端的不建任务', () => {
  let said = null;
  const run = (answer) => (lines, vars) => { said = { text: lines.join('; '), vars }; return answer; };
  assert.equal(launchAsUser('C:\\某 处\\x.vbs', { task: 'x-once', run: run('started') }), true);
  assert.deepEqual(said.vars, { SUITE_VBS: 'C:\\某 处\\x.vbs', SUITE_TASK: 'x-once' }, '路径走环境变量，不拼进命令里');
  assert.match(said.text, /-LogonType Interactive -RunLevel Limited/);
  assert.match(said.text, /-AllowStartIfOnBatteries -DontStopIfGoingOnBatteries/, '笔记本拔了电源也要能起');
  assert.match(said.text, /finally \{ Unregister-ScheduledTask/, '没跑成也要删');
  assert.ok(said.text.indexOf("Write-Output 'plain'; exit 0") < said.text.indexOf('Register-ScheduledTask'), '先看是不是管理员');
  assert.equal(launchAsUser('x', { task: 'x', run: run('plain') }), false);
});

test('起后台：一种办法起不来就换下一种，起来了就不再多起', { skip: process.platform === 'win32' }, async (t) => {
  const address = path.join(room(t), 'c.sock');
  const tried = [];
  let server = null;
  t.after(() => server?.close());
  const up = async () => { tried.push('起来了'); server = await serveControl(address, () => ({ ok: true, pid: 7 })); };
  const heard = [];
  const start = (...ways) => startDaemon({ paths: { control: address, log: '日志' }, ways, say: (text) => heard.push(text), timeoutMs: 300 });
  await assert.rejects(start(() => { tried.push('没动静'); }), /后台没起来，看日志：日志/);
  assert.deepEqual(heard, [], '只有一种办法的系统上，不提权限的事');
  assert.equal((await start(() => { tried.push('不用'); return false; }, up, () => { tried.push('多余'); })).pid, 7);
  assert.deepEqual(heard, [], '普通终端里第一种本来就不用');
  await new Promise((resolve) => server.close(resolve));
  await start(() => { tried.push('报错'); throw new Error('Task result: 267011'); }, up);
  assert.deepEqual(tried, ['没动静', '不用', '起来了', '报错', '起来了']);
  assert.match(heard.join(), /没能用普通权限起后台/);
});

test('后台权限比这个窗口高：说清楚怎么回事、怎么办，不甩原始报错', { skip: process.platform === 'win32' || process.getuid?.() === 0 }, async (t) => {
  const address = path.join(room(t), 'c.sock');
  const server = await serveControl(address, () => ({ ok: true }));
  t.after(() => server.close());
  fs.chmodSync(address, 0o000);
  await assert.rejects(askDaemon(address, { cmd: 'status' }), (error) => /没有权限连上后台/.test(error.message) && !/EACCES|EPERM/.test(error.message) && error.cause.code === 'EACCES');
});

test('Linux 开机启动项写得对', (t) => {
  const file = path.join(room(t), 'autostart', 'x.desktop');
  writeStartup(file, { platform: 'linux', node: '/usr/bin/node', args: ['/a b/cli.mjs', 'run'] });
  assert.match(fs.readFileSync(file, 'utf8'), /^Exec="\/usr\/bin\/node" "\/a b\/cli\.mjs" "run"$/m);
});

test('远端的 agent：眼前的对话刚换时刻就勤问；一次没回话先沿用，半分钟都没有才算不在；断开了马上不算', async () => {
  let clock = 0;
  let up = true;
  let linked = true;
  let asked = 0;
  const tree = { worktreeId: 'w1', agents: [{ orcaSessionId: 's1', agentType: 'claude', state: 'working' }] };
  const far = { id: 'far', call: async () => { asked += 1; if (!up) throw new Error('没回话'); return { snapshotId: 'x', worktrees: [tree] }; } };
  const local = { id: 'local', call: async () => ({ snapshotId: 'y', worktrees: [] }) };
  const win = { performance: { now: () => clock }, document: { hasFocus: () => true } };
  const collector = createCollector({ win, orca: { hosts: async () => (linked ? [local, far] : [local]) } });
  const ids = async (after) => { clock += after; return (await collector.collect({ agents: true })).agents.map((row) => row.id); };
  assert.deepEqual(await ids(0), ['s1']);
  assert.deepEqual(collector.homeOf('s1'), { host: 'far', tree: 'w1' });
  await ids(1500);
  assert.equal(asked, 1, '刚问过，先不问');
  collector.hurry();
  await ids(1500);
  assert.equal(asked, 2, '眼前的对话有动静，马上再问');
  await ids(5000);
  assert.equal(asked, 3, '看着的时候和本机一样五秒一次');
  up = false;
  assert.deepEqual(await ids(5000), ['s1'], '一次没回话，人还在');
  assert.deepEqual(await ids(40_000), [], '一直没有，就不算在了');
  up = true;
  assert.deepEqual(await ids(5000), ['s1']);
  linked = false;
  assert.deepEqual(await ids(5000), []);
});

/** 最小的本地调试端口替身：收 WebSocket 帧，按 onMessage 回话；ignoreClose 为真时故意不回关闭帧、不断 TCP。 */
async function mockCdpServer(t, { onMessage, ignoreClose = true }) {
  const WS_GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';
  const sendFrame = (socket, opcode, body, fin = true) => {
    const data = Buffer.isBuffer(body) ? body : Buffer.from(body);
    const len = data.length;
    const head = len < 126
      ? Buffer.from([(fin ? 0x80 : 0) | opcode, len])
      : len < 65536
        ? Buffer.from([(fin ? 0x80 : 0) | opcode, 126, len >> 8, len & 0xff])
        : (() => { const b = Buffer.alloc(10); b[0] = (fin ? 0x80 : 0) | opcode; b[1] = 127; b.writeBigUInt64BE(BigInt(len), 2); return b; })();
    socket.write(Buffer.concat([head, data]));
  };
  const sockets = new Set();
  const all = new Set();
  let opened = 0;
  let ended = 0;
  let closeFrames = 0;
  let server;
  server = http.createServer((req, res) => {
    if (req.url === '/json/version') {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ webSocketDebuggerUrl: `ws://127.0.0.1:${server.address().port}/devtools/browser/test` }));
      return;
    }
    res.writeHead(404).end();
  });
  server.on('upgrade', (req, socket) => {
    opened += 1;
    sockets.add(socket);
    all.add(socket);
    const accept = createHash('sha1').update(`${req.headers['sec-websocket-key']}${WS_GUID}`).digest('base64');
    socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`);
    let buf = Buffer.alloc(0);
    socket.on('data', (chunk) => {
      buf = Buffer.concat([buf, chunk]);
      while (buf.length >= 2) {
        const opcode = buf[0] & 0x0f;
        const masked = (buf[1] & 0x80) !== 0;
        let len = buf[1] & 0x7f;
        let at = 2;
        if (len === 126) { if (buf.length < 4) return; len = buf.readUInt16BE(2); at = 4; }
        else if (len === 127) { if (buf.length < 10) return; len = Number(buf.readBigUInt64BE(2)); at = 10; }
        const total = at + (masked ? 4 : 0) + len;
        if (buf.length < total) return;
        const raw = buf.subarray(0, total);
        buf = buf.subarray(total);
        const body = Buffer.from(raw.subarray(at + (masked ? 4 : 0)));
        if (masked) {
          const mask = raw.subarray(at, at + 4);
          for (let i = 0; i < body.length; i += 1) body[i] ^= mask[i & 3];
        }
        if (opcode === 0x8) {
          closeFrames += 1;
          if (!ignoreClose) { sendFrame(socket, 0x8, Buffer.alloc(0)); socket.end(); }
          return;
        }
        if (opcode === 0x1) {
          const msg = JSON.parse(body.toString('utf8'));
          onMessage({ msg, socket, sendFrame, sendJson: (obj) => sendFrame(socket, 0x1, JSON.stringify(obj)) });
        }
      }
    });
    let done = false;
    const markEnded = () => {
      if (done) return;
      done = true;
      ended += 1;
      sockets.delete(socket);
    };
    socket.on('end', markEnded);
    socket.on('close', markEnded);
    socket.on('error', () => {});
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => {
    for (const s of all) s.destroy();
    return new Promise((resolve) => server.close(resolve));
  });
  return {
    port: server.address().port,
    stats: () => ({ opened, closed: ended, live: sockets.size, closeFrames }),
  };
}

test('OrcaLink.connect：连上端口后半路失败时当场关掉连接，不留没人管的旧连接', async (t) => {
  let attempt = 0;
  const mock = await mockCdpServer(t, {
    ignoreClose: false,
    onMessage({ msg, sendJson }) {
      if (msg.method === 'Target.getTargets') {
        attempt += 1;
        if (attempt === 1) return sendJson({ id: msg.id, error: { message: '还没准备好' } });
        return sendJson({ id: msg.id, result: { targetInfos: [] } });
      }
      if (msg.method === 'Target.setDiscoverTargets') {
        if (attempt === 2) return sendJson({ id: msg.id, error: { message: '监听失败' } });
        return sendJson({ id: msg.id, result: {} });
      }
      return sendJson({ id: msg.id, result: {} });
    },
  });
  const dataDir = room(t);
  fs.writeFileSync(path.join(dataDir, 'DevToolsActivePort'), `${mock.port}\n/devtools/browser/test\n`);
  const link = new OrcaLink({ dataDir, scripts: [] });
  let disconnects = 0;
  link.on('disconnected', () => { disconnects += 1; });

  await assert.rejects(() => link.connect(), /还没准备好/);
  assert.equal(link.connection, null);
  await assert.rejects(() => link.connect(), /监听失败/);
  assert.equal(link.connection, null);
  assert.equal(disconnects, 0, '连都没连成不算断线');

  const deadline = Date.now() + 2000;
  while ((mock.stats().live > 0 || mock.stats().closeFrames < 2) && Date.now() < deadline) await wait(25);
  assert.deepEqual(mock.stats(), { opened: 2, closed: 2, live: 0, closeFrames: 2 }, '前两次没连成的连接都已经关掉');

  await link.connect();
  assert.equal(mock.stats().live, 1);
  link.close();
  const end = Date.now() + 2000;
  while (mock.stats().live > 0 && Date.now() < end) await wait(25);
  assert.deepEqual(mock.stats(), { opened: 3, closed: 3, live: 0, closeFrames: 3 });
});

test('后台 run 命令：调试端口收到关闭帧故意不回时，stop 返回后 2 秒内进程退出、日志最后一行在', async (t) => {
  const mock = await mockCdpServer(t, {
    ignoreClose: true,
    onMessage({ msg, sendJson }) {
      if (msg.method === 'Target.getTargets') return sendJson({ id: msg.id, result: { targetInfos: [] } });
      return sendJson({ id: msg.id, result: {} });
    },
  });
  const dir = room(t);
  const dataDir = path.join(dir, 'orca');
  fs.mkdirSync(dataDir, { recursive: true });
  fs.writeFileSync(path.join(dataDir, 'DevToolsActivePort'), `${mock.port}\n/devtools/browser/test\n`);

  const env = { ...process.env, HOME: dir, XDG_CONFIG_HOME: dir, APPDATA: dir, USERPROFILE: dir };
  delete env.ORCA_USER_DATA_PATH;
  const paths = suitePaths({ env, home: dir });
  const child = spawn(process.execPath, [path.join(ROOT, 'cli.mjs'), 'run', '--orca-data', dataDir], {
    cwd: ROOT,
    env,
    stdio: 'ignore',
    windowsHide: true,
  });
  t.after(() => { if (child.exitCode === null && !child.signalCode) child.kill('SIGKILL'); });

  const waitConnected = Date.now() + 8000;
  let status = null;
  while (Date.now() < waitConnected) {
    status = await askDaemon(paths.control, { cmd: 'status' }).catch(() => null);
    if (status?.state === 'connected') break;
    await wait(80);
  }
  assert.equal(status?.state, 'connected');
  assert.equal(mock.stats().live, 1);

  const exited = new Promise((resolve) => child.once('exit', (code, signal) => resolve({ code, signal })));
  const stoppedAt = Date.now();
  assert.equal(await stopDaemon(paths), true);
  const done = await Promise.race([exited, wait(2000).then(() => 'timeout')]);
  assert.notEqual(done, 'timeout', `stop 后超过 2 秒仍未退出（已等 ${Date.now() - stoppedAt} ms）`);
  assert.deepEqual(done, { code: 0, signal: null });
  assert.ok(mock.stats().closeFrames >= 1, '应该发过 WebSocket 关闭帧');

  const lines = fs.readFileSync(paths.log, 'utf8').trim().split(/\r?\n/);
  assert.match(lines.at(-1), /后台停下，收拾了 0 个窗口$/);

  const end = Date.now() + 2000;
  while (mock.stats().live > 0 && Date.now() < end) await wait(25);
  assert.equal(mock.stats().live, 0, '旧进程退出后不再留着调试端口上的连接');
});

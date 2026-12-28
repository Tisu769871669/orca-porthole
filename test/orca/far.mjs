// 在远端对话里走一遍，每样记下要多久。验收的“远端对话”那步用它；也能单独跑，改之前改之后各量一次：
//   node test/orca/far.mjs --orca <可执行文件> --server <服务端的 bin/orca-ide> [--rtt 280] [--shots 目录]
import fs from 'node:fs';
import path from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';
import { DOM_ATTR, PAGE_KEY, SLUG } from '../../src/identity.mjs';
import { Lab, lockLab, until } from './lab.mjs';
import { RemoteHost } from './remote.mjs';

// 在页面里每 10 毫秒看一眼，变了就记一笔。隔着调试端口问，来回的工夫会算进去。
const RECORDER = `window.__far?.stop(); window.__far = (() => {
  const rows = []; let last = ''; let zero = performance.now();
  const seen = (css) => [...document.querySelectorAll(css)].find((n) => n.getClientRects().length);
  const look = () => {
    const all = globalThis[Symbol.for(${JSON.stringify(PAGE_KEY)})]?.stats(); if (!all) return;
    const c = all.chats[0];
    const now = {
      id: c?.chat?.id ?? null, moment: c?.moment.name ?? null, feed: c?.feed ?? null, context: c?.context?.percent ?? null, link: c?.link ?? null,
      model: c?.options?.model?.id ?? null, effort: c?.options?.effort ?? null, models: c?.options?.models?.length ?? 0, speed: c?.speed?.now != null, skin: all.skin,
      busy: seen('[data-native-chat-root]')?.getAttribute('data-native-chat-working') === 'true', card: Boolean(seen('[data-native-chat-approval-card]')),
    };
    const text = JSON.stringify(now);
    if (text !== last) { rows.push([Math.round(performance.now() - zero), now]); last = text; }
  };
  const timer = setInterval(look, 10);
  return { rows, stop: () => clearInterval(timer), mark() { rows.length = 0; last = ''; zero = performance.now(); look(); } };
})(); 0`;

/**
 * @param install 重新装一遍我们的界面（记着的读数、流都从头来）
 * @returns {{ table: { 名字: 毫秒 }, notes: { … } }} 没等到的是 null
 */
export async function walk({ lab, far, install, shot = async () => {}, skins = ['ziwu', 'qiming'] }) {
  const table = {};
  const notes = {};
  const stats = () => lab.suite('suite.stats()');
  const chat = async () => (await stats()).chats[0];
  const inside = (id, fn) => lab.eval(`(${fn})([...document.querySelectorAll('[${DOM_ATTR}="${id}"]')].find((n) => n.shadowRoot).shadowRoot)`);
  const press = async (id, css) => {
    const at = await until(`${id} 里的 ${css}`, () => inside(id, `(r) => { const n = r.querySelector(${JSON.stringify(css)}); if (!n?.getClientRects().length) return null; const b = n.getBoundingClientRect(); return [b.x + b.width / 2, b.y + b.height / 2]; }`), { timeoutMs: 5000 });
    await lab.point(...at);
    await wait(150);
  };
  const mark = () => lab.eval('window.__far.mark()');
  const rows = () => lab.eval('window.__far.rows');
  /** 从 mark 起，头一次变成这样是第几毫秒。from 是从哪一刻算起。 */
  const when = (list, test, from = 0) => { const at = list.find(([t, now]) => t >= from && test(now))?.[0]; return at === undefined ? null : at - from; };
  const moment = (...names) => until(`时刻 ${names}`, async () => names.includes((await chat())?.moment.name), { timeoutMs: 25_000, everyMs: 30 });
  const tab = (id) => lab.click(`css:[data-tab-id="structured-agent-session-${id}"]`);
  const id = async () => (await chat())?.chat?.id ?? null;
  const visit = async (name) => {
    const at = await until(`侧栏里的 ${name}`, () => lab.eval(`(() => { const n = [...document.querySelectorAll('[role=option][data-worktree-id]')].find((x) => x.dataset.worktreeId.endsWith('${name}')); const b = n?.getBoundingClientRect(); return b?.width ? [b.x + 60, b.y + 14] : null; })()`), { timeoutMs: 15_000 });
    await lab.point(...at);
    await until(`到了 ${name}`, () => lab.eval(`document.querySelector('[data-tab-group-strip-id]')?.dataset.worktreeId.endsWith('${name}')`), { timeoutMs: 15_000 });
    await wait(1200); // 刚打开还在排版，这时弹出的菜单会被它收掉
  };
  /** 新开一个对话，等它接上。返回会话号。 */
  const fresh = async () => {
    const before = await id();
    await lab.newChat();
    const mine = await until('新对话', async () => { const now = await id(); return now && now !== before && now; }, { timeoutMs: 20_000 });
    await until('接上了', async () => (await chat()).feed === 'live', { timeoutMs: 20_000 });
    return mine;
  };
  /** 说一句，从按下回车算起。 */
  const say = async (text) => { await lab.type(text); await wait(150); await mark(); await lab.key('Enter'); };

  await far.call('settings.update', { nativeChatPermissionMode: 'ask' });
  for (const name of ['far-one', 'far-two']) await far.folder(name);
  // 刚配上对就加，Orca 还没开始听这台主机的通知，侧栏里就没有。等不到就再加一个，让它重看一遍。
  // 不装我们的界面单独量过九次：不管加不加，都要到配对后 14 到 15 秒才出现，Orca 自己 15 秒一轮。错过一轮要等下一轮，所以等够两轮多。
  const listed = (ms) => until('侧栏里有 far-one', () => lab.eval(`Boolean([...document.querySelectorAll('[role=option][data-worktree-id]')].find((x) => x.dataset.worktreeId.endsWith('far-one')))`), { timeoutMs: ms });
  await listed(6000).catch(async () => { notes.nudged = true; await far.folder('far-three'); await listed(40_000); });
  await visit('far-one');
  await lab.eval(RECORDER);

  // 新开的对话、五个时刻
  await mark();
  const one = await fresh();
  let seen = await rows();
  table['新开一个对话：接上数据流'] = when(seen, (now) => now.feed === 'live', when(seen, (now) => now.id === one));
  await say('说几句，1 秒');
  await moment('done');
  seen = await rows();
  table['发出去：显示在想'] = when(seen, (now) => now.moment === 'think');
  notes.moments = seen.map(([, now]) => now.moment).filter((name, i, all) => name !== all[i - 1]);
  table['Orca 停下以后：显示做完'] = Math.max(0, when(seen, (now) => now.moment === 'done') - seen[seen.findLastIndex(([, now]) => now.busy) + 1][0]);
  notes.context = (await chat()).context;
  const two = await fresh();
  await say('请批准，1 秒');
  await moment('wait');
  seen = await rows();
  table['批准卡片出来：显示等你'] = Math.max(0, when(seen, (now) => now.moment === 'wait') - when(seen, (now) => now.card));
  await lab.click('Allow once');
  await moment('done');
  await say('这次出错，1 秒');
  await moment('fail');

  // 选模型、选强度、换皮肤
  await press('gauges', '.model');
  await lab.page.send('Input.insertText', { text: 'opus' });
  await wait(400);
  await mark();
  await lab.key('Enter');
  await until('换好模型', async () => (await chat()).options.model.id === 'claude-opus-5-6', { timeoutMs: 6000 });
  table['选模型：换好'] = when(await rows(), (now) => now.model === 'claude-opus-5-6');
  await until('面板关了', async () => (await chat()).panel === null);
  await until('知道有几档', async () => (await chat()).options.efforts.length === 5);
  await wait(400);
  const level = (await chat()).options.effort;
  await press('gauges', '.effort');
  await lab.key('ArrowUp');
  await wait(100);
  await mark();
  await lab.key('Enter');
  await until('换好强度', async () => (await chat()).options.effort !== level, { timeoutMs: 6000 });
  table['选强度：换好'] = when(await rows(), (now) => now.effort !== level);
  const times = [];
  for (const skin of skins) {
    await mark();
    const began = Date.now();
    const { code, out } = await lab.cli('skin', skin);
    if (code) throw new Error(out);
    times.push(Date.now() - began);
    await wait(900);
    await shot(`远端-${skin}`);
  }
  table['换皮肤（命令前后一共）'] = Math.max(...times);

  // 伙伴：它一开工就走开，看多久露面；再点它跳回来
  await tab(one);
  await until('到第一个对话', async () => await id() === one);
  await wait(300);
  await say('说几句，14 秒');
  await wait(900);
  await visit('far-two');
  await fresh();
  const pet = await until('那只露面', async () => { const all = (await stats()).state.agents.list.find((item) => item.id === one && ['start', 'work'].includes(item.state)); return all && await inside('buddies', `(r) => r.querySelectorAll('button[data-state=busy]').length`) && all; }, { timeoutMs: 40_000 }).catch(() => null);
  table['别的对话开工：伙伴露面'] = pet && pet.at - pet.since;
  await wait(400);
  await mark();
  if (await inside('buddies', `(r) => r.querySelectorAll('button[data-state=busy]').length`)) {
    await press('buddies', 'button[data-state=busy]');
    await until('跳回去', async () => await id() === one, { timeoutMs: 10_000 }).catch(() => {});
  }
  table['点伙伴：跳过去'] = when(await rows(), (now) => now.id === one);
  if (await id() !== one) { await visit('far-one'); await tab(one); }
  await moment('done', 'idle');

  // 切标签：一个在写，一个闲着，来回切
  const swap = async (to) => {
    await mark();
    await tab(to);
    await until('切过去', async () => await id() === to);
    await wait(2600);
    const list = await rows();
    const from = when(list, (now) => now.id === to);
    return { list, from, blank: (key) => { const at = when(list, (now) => now.id === to && now[key] !== null, from); return at; } };
  };
  await say('直接写，90 秒');
  await moment('write');
  const back = await swap(two);
  table['切回看过的：模型、强度空多久'] = Math.max(back.blank('model'), back.blank('effort'));
  table['切回看过的：上下文空多久'] = back.blank('context');
  table['切回看过的：接上数据流'] = when(back.list, (now) => now.id === two && now.feed === 'live', back.from);
  const busy = await swap(one);
  table['切回正在写的：显示在写'] = when(busy.list, (now) => now.id === one && now.moment === 'write', busy.from);

  // 第一次打开：重新装一遍，什么都不记得
  await tab(two);
  await until('到第二个对话', async () => await id() === two);
  await install();
  await lab.eval(RECORDER);
  await until('装好', async () => (await chat())?.feed === 'live', { timeoutMs: 20_000 });
  const first = await swap(one);
  table['第一次打开：模型、强度'] = Math.max(first.blank('model'), first.blank('effort'));
  table['第一次打开：上下文'] = first.blank('context');
  table['第一次打开正在写的：显示在写'] = when(first.list, (now) => now.id === one && now.moment === 'write', first.from);
  if (table['第一次打开正在写的：显示在写'] === null) table['第一次打开正在写的：显示在写'] = await moment('write').then(async () => when(await rows(), (now) => now.id === one && now.moment === 'write', first.from), () => null);

  // 写到一半断线十秒
  await mark();
  far.relay.cut();
  await wait(5000);
  await shot('远端-断线');
  notes.offline = await inside('gauges', `(r) => r.host.isConnected && [...r.querySelectorAll('.level, .afloat')].map((n) => n.textContent).join('')`).catch(() => '');
  await wait(5000);
  table['断线：说清读数是断线前的'] = when(await rows(), (now) => now.link === 'lost');
  await mark();
  far.relay.mend();
  const began = Date.now();
  await far.online();
  notes.hostBack = Date.now() - began; // 主机连回来是 Orca 自己的事，它退避着重试
  await until('接回来', async () => { const now = await chat(); return now.feed === 'live' && now.moment.name === 'write'; }, { timeoutMs: 45_000 }).catch(() => {});
  seen = await rows();
  table['网好了以后：又显示在写'] = when(seen, (now) => now.feed === 'live' && now.moment === 'write');
  notes.after = { id: await id(), one };
  await lab.click('css:[data-native-chat-critical-action="stop"]').catch(() => {});
  await lab.eval('window.__far.stop()');
  return { table, notes };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const arg = (name) => { const i = process.argv.indexOf(`--${name}`); return i < 0 ? null : process.argv[i + 1]; };
  lockLab();
  const lab = new Lab(arg('orca'));
  const far = new RemoteHost({ lab, server: arg('server'), rtt: Number(arg('rtt') ?? 280) });
  const quit = async (code) => { await lab.cli('stop'); await far.close(); await lab.close(); process.exit(code); };
  for (const name of ['SIGINT', 'SIGTERM']) process.once(name, () => quit(130));
  try {
    await lab.startScreen();
    await Promise.all([lab.startOrca(), far.start()]);
    await lab.openChat();
    await far.pair();
    const install = async () => { await lab.cli('stop'); const { code, out } = await lab.cli('install'); if (code) throw new Error(out); await until('皮肤挂上', async () => (await lab.suite('suite.stats()')).skin, { timeoutMs: 20_000 }); };
    await install();
    const shots = arg('shots');
    const { table, notes } = await walk({ lab, far, install, shot: async (name) => { if (shots) await lab.shot(path.join(shots, `${name}.png`)); } });
    for (const [name, ms] of Object.entries(table)) console.log(`${String(ms ?? '没等到').padStart(7)}  ${name}`);
    console.log(JSON.stringify(notes));
    await quit(0);
  } catch (error) {
    console.error(`出错：${error.stack}`);
    if (arg('shots')) await lab.shot(path.join(arg('shots'), '出错.png')).catch(() => {});
    try { console.error(fs.readFileSync(path.join(lab.config, SLUG, 'daemon.log'), 'utf8').split('\n').slice(-8).join('\n')); } catch {}
    await quit(1);
  }
}

// 真 Orca 验收：node test/orca/accept.mjs --orca <解开的安装包>/opt/Orca/orca-ide [--only 装,时刻,…] [--shots 目录] [--skin qiming,ziwu]
// --skin 只管「面板」那一步：换上这几套各跑一遍，不写就用测试皮肤。要是 src/skins 里有的。
// --server <解开的服务端>/bin/orca-ide 才有「远端对话」那步：再起一份隔离的远端主机，中间隔着来回 0.28 秒的慢线。
// Orca 升级后也拿它跑一遍。
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { walk } from './far.mjs';
import { Lab, lockLab, until } from './lab.mjs';
import { RemoteHost } from './remote.mjs';
import { BINDING, DOM_ATTR, PAGE_KEY, SLUG, STARTUP_BASENAME } from '../../src/identity.mjs';
import { ANCHORS } from '../../src/page/adapter/anchors.js';

const arg = (name) => { const i = process.argv.indexOf(`--${name}`); return i < 0 ? null : process.argv[i + 1]; };
const orca = arg('orca');
if (!orca || !fs.existsSync(orca)) {
  console.error('要用 --orca 指明 Orca 的可执行文件');
  process.exit(2);
}
const server = arg('server');
if (server && !fs.existsSync(server)) {
  console.error(`没有这个服务端：${server}`);
  process.exit(2);
}
const only = arg('only')?.split(',');
const shots = arg('shots');
const WEAR = arg('skin')?.split(',') ?? ['paper'];
const STRESS = ['--extra', fileURLToPath(new URL('../stress', import.meta.url))];
const QUIET_MS = 10_000;

lockLab();

const lab = new Lab(orca);

// 测试皮肤现场拼：两套测试皮肤都配上朴素画法，换皮肤、空闲这些步骤才是带着真部件跑的；
// 再给每个部件各做一套“只有它是坏的”，看是不是只有它自己不见。
const PLAIN = fileURLToPath(new URL('../bench/skins/plain', import.meta.url));
const PARTS = fs.readdirSync(fileURLToPath(new URL('../../src/parts', import.meta.url))).filter((name) => name.endsWith('.js')).map((name) => name.slice(0, -3));
const BENCH_DIR = path.join(lab.dir, 'bench');
fs.cpSync(fileURLToPath(new URL('../bench', import.meta.url)), BENCH_DIR, { recursive: true });
for (const id of ['paper', 'ink']) for (const file of ['box.js', ...fs.readdirSync(path.join(PLAIN, 'draw')).map((name) => `draw/${name}`)]) fs.cpSync(path.join(PLAIN, file), path.join(BENCH_DIR, 'skins', id, file));
for (const id of PARTS) {
  const dir = path.join(BENCH_DIR, 'skins', `broken-${id}`);
  fs.cpSync(PLAIN, dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'draw', `${id}.js`), `export default { slot: '${id === 'settings' ? 'window' : 'pane'}', mount: () => ({ update() { throw new Error('故意弄坏 ${id}'); } }) };\n`);
}
// 一套想把发送键挪到窗口外面去的，看它会不会把人的发送键弄丢。
const FAR = path.join(BENCH_DIR, 'skins', 'far');
fs.cpSync(PLAIN, FAR, { recursive: true });
fs.writeFileSync(path.join(FAR, 'draw', 'send.js'), "export default { slot: 'send', mount(ctx) { ctx.bend({ x: 4000, y: 0, inset: 40 }); return {}; } };\n");
const BENCH = ['--extra', BENCH_DIR];
for (const name of ['SIGINT', 'SIGTERM']) process.once(name, async () => { await lab.cli('stop'); await lab.close(); process.exit(130); });
const results = [];
let finished = false; // 哪一步半路出错，它起的观察循环也要停，不然进程退不出去
const stats = () => lab.suite('suite.stats()');
const chat = async () => (await stats()).chats[0];
const line = () => lab.eval(`document.querySelector('[${DOM_ATTR}="probe"]')?.shadowRoot.textContent ?? ''`);
/** 在某个部件自己的 Shadow DOM 里跑一段：fn 收到的 r 是它的根。 */
const inside = (id, fn) => lab.eval(`(${fn})([...document.querySelectorAll('[${DOM_ATTR}="${id}"]')].find((n) => n.shadowRoot).shadowRoot)`);
const press = async (id, css) => {
  const at = await until(`${id} 里的 ${css}`, () => inside(id, `(r) => { const n = r.querySelector(${JSON.stringify(css)}); if (!n?.getClientRects().length) return null; const b = n.getBoundingClientRect(); return [b.x + b.width / 2, b.y + b.height / 2]; }`), { timeoutMs: 5000 });
  await lab.point(...at);
  await wait(150);
};
const panel = async () => { const now = await stats(); return now.chats[0]?.panel ?? now.state.panel; };
const aim = (id) => inside(id, `(r) => r.querySelector('[data-aim]')?.dataset.pick ?? null`);
/** 对话区里一处空地方，不在我们的东西上。面板有大有小，写死坐标会点到面板里面。 */
const outside = () => lab.eval(`(() => {
  const b = document.querySelector('[data-native-chat-root]').getBoundingClientRect();
  for (let y = b.top + 60; y < b.bottom; y += 30) for (let x = b.left + 20; x < b.right; x += 30) {
    const n = document.elementFromPoint(x, y);
    if (n && !n.closest('[${DOM_ATTR}], button, a, input, [role=button], [data-composer-field]')) return [x, y];
  }
  return null;
})()`);
const focused = () => lab.eval(`document.activeElement?.closest('[data-composer-field]') ? '输入框' : document.activeElement?.getAttribute('${DOM_ATTR}') ?? '别处'`);
const orcaModel = () => lab.eval(`document.querySelector('[data-composer-control="model"] button').getAttribute('aria-label')`);
const pick = (id) => lab.eval(`document.querySelector('[${DOM_ATTR}="chooser"]').shadowRoot.querySelector('[data-id="${id}"]').click()`);
const wearing = (id) => until(`换成 ${id}`, async () => (await stats()).skin === id, { timeoutMs: 8000, everyMs: 15 });
const spreading = () => until('开始漫开', async () => (await stats()).spreading, { timeoutMs: 8000, everyMs: 10 });
const still = () => until('漫完', async () => !(await stats()).spreading, { timeoutMs: 5000 });
/** 接连点了几下，后台要排队换：这几下在后台都回完话、一直停在这套、也漫完了，稳住两秒半才算数。 */
const steady = async (id, saved = 0) => {
  let since = Date.now();
  await until(`稳稳停在 ${id}`, async () => {
    const now = await lab.eval(`(() => { const s = globalThis[Symbol.for(${JSON.stringify(PAGE_KEY)})].stats(); return { skin: s.skin, spreading: s.spreading, saved: window.__saved ?? 0 }; })()`);
    if (now.saved < saved || now.skin !== id || now.spreading) since = Date.now();
    return Date.now() - since > 2500;
  }, { timeoutMs: 20_000, everyMs: 40 });
};
/** 把输入框清空。 */
const clear = async () => { await until('光标在输入框里', async () => { if (await lab.dismissTour()) await wait(400); return lab.eval(`(() => { const n = document.querySelector('[data-composer-field] [contenteditable=true]'); n.focus(); return n.contains(document.activeElement); })()`); }); for (const [name, code] of [['a', 65], ['Backspace', 8]]) for (const type of ['keyDown', 'keyUp']) await lab.page.send('Input.dispatchKeyEvent', { type, key: name, code: name === 'a' ? 'KeyA' : name, windowsVirtualKeyCode: code, modifiers: name === 'a' ? 2 : 0 }); };
const calm = () => until('闲下来', async () => ['idle', 'done', 'fail'].includes((await chat())?.moment.name), { timeoutMs: 20_000 });
const mounted = async (id) => (await stats()).parts.find((part) => part.id === id)?.mounted ?? 0;
const moment = (name, timeoutMs = 15_000) => until(`时刻 ${name}`, async () => (await chat())?.moment.name === name, { timeoutMs, everyMs: 30 });
const shot = async (name) => {
  if (!shots) return;
  const { data } = await lab.page.send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(path.join(shots, `${name}.png`), Buffer.from(data, 'base64'));
};

async function reload() {
  await lab.eval('window.__old = true');
  await lab.page.send('Page.reload');
  await until('换成新文档', () => lab.eval('!window.__old'));
}

/** 重新装一次，等指定的部件挂上。 */
async function reinstall(extra, ready) {
  await lab.cli('stop');
  const { code, out } = await lab.cli('install', ...extra);
  assert.equal(code, 0, out);
  await until('装好', ready);
}
const probeReady = async () => (await line()).includes('空闲');

// 在装之前先把页面的定时器、临时网址、画布这些都登记起来，只算我们脚本要的。
const WATCH = `(() => {
  const ours = () => new Error().stack.includes('${SLUG}://');
  const track = window.__track = { timers: new Map(), urls: new Set(), boards: [] };
  for (const [set, clear, once] of [['setTimeout', 'clearTimeout', true], ['setInterval', 'clearInterval', false], ['requestAnimationFrame', 'cancelAnimationFrame', true]]) {
    const realSet = window[set].bind(window); const realClear = window[clear].bind(window);
    window[set] = (fn, ...rest) => {
      const mine = ours();
      const id = realSet((...args) => { if (once) track.timers.delete(set + id); return fn(...args); }, ...rest);
      if (mine) track.timers.set(set + id, set);
      return id;
    };
    window[clear] = (id) => { track.timers.delete(set + id); realClear(id); };
  }
  const { createObjectURL, revokeObjectURL } = URL;
  URL.createObjectURL = (blob) => { const url = createObjectURL.call(URL, blob); if (ours()) track.urls.add(url); return url; };
  URL.revokeObjectURL = (url) => { track.urls.delete(url); revokeObjectURL.call(URL, url); };
  const { getContext } = HTMLCanvasElement.prototype;
  HTMLCanvasElement.prototype.getContext = function (...args) { const g = getContext.apply(this, args); if (ours() && g) track.boards.push([this, g]); return g; };
})()`;

/** 现在页面上留着多少我们的东西。 */
async function footprint() {
  await lab.page.send('HeapProfiler.collectGarbage');
  const { metrics } = await lab.page.send('Performance.getMetrics');
  const metric = (name) => metrics.find((item) => item.name === name).value;
  return {
    ...JSON.parse(await lab.eval(`JSON.stringify({
      hosts: document.querySelectorAll('[${DOM_ATTR}]').length,
      sheets: document.adoptedStyleSheets.length, styles: document.querySelectorAll('style').length,
      timers: [...__track.timers.values()].sort().join(','), urls: __track.urls.size,
      canvases: __track.boards.filter(([node, g]) => node.width > 0 || node.isConnected || (g instanceof WebGLRenderingContext && !g.isContextLost())).length,
    })`)),
    listeners: metric('JSEventListeners'), nodes: metric('Nodes'),
  };
}

/** 写字时按住 0.1 秒再松手：读数条、额度页签各点 40 下，一下不许丢；再用 Tab 停在读数条上，看焦点留不留得住。 */
async function steadyPress() {
  const PRESSES = 40;
  // 按在数字上，那是正在变的地方；没有数字就按正中间。
  const spots = (id, css) => inside(id, `(r) => [...r.querySelectorAll('${css}')].filter((n) => n.getClientRects().length).map((n) => {
    const walk = document.createTreeWalker(n, NodeFilter.SHOW_TEXT);
    let text; while ((text = walk.nextNode()) && !/\\d/.test(text.data));
    const range = document.createRange(); range.selectNodeContents(text ?? n);
    const b = range.getBoundingClientRect();
    return { at: [b.x + b.width / 2, b.y + b.height / 2], open: n.dataset.open, pick: n.dataset.pick, on: n.getAttribute('aria-selected') === 'true' };
  })`);
  const speeds = async () => (await chat()).speed?.now;
  const lost = [];
  const pressed = new Set();
  for (let i = 0; i < PRESSES; i += 1) {
    const all = await spots('gauges', 'button[data-open]');
    const { at, open } = all[i % all.length];
    pressed.add(`${i % all.length}`);
    await lab.point(...at, 'click', 100);
    if (await panel() === open) await lab.key('Escape');
    else lost.push(`读数条第 ${i + 1} 下（${open}）`);
    await until('面板关了', async () => await panel() === null);
  }
  await press('gauges', '[data-open=quota]');
  for (let i = 0; i < PRESSES; i += 1) {
    const all = await spots('quota', '[role=tab][data-pick]');
    assert.ok(all.length >= 3, `额度页签只有 ${all.length} 个`);
    const { at, pick: id } = all[(all.findIndex((tab) => tab.on) + 1) % all.length];
    await lab.point(...at, 'click', 100);
    await until('翻过去', async () => (await spots('quota', '[role=tab][data-pick]')).find((tab) => tab.on)?.pick === id, { timeoutMs: 600, everyMs: 20 }).catch(() => lost.push(`页签第 ${i + 1} 下（${id}）`));
  }
  await lab.key('Escape');
  await until('焦点回输入框', async () => await focused() === '输入框');
  // Tab 停在读数条上，速率变过四次，还是停在同一个按钮上
  for (let i = 0; i < 30 && await focused() !== 'gauges'; i += 1) await lab.key('Tab');
  assert.equal(await focused(), 'gauges', '按 Tab 走不到读数条');
  await inside('gauges', `(r) => { window.__held = r.activeElement; }`);
  const seen = new Set();
  await until('速率在变', async () => seen.add(await speeds()).size > 4, { timeoutMs: 15_000 });
  const kept = await inside('gauges', `(r) => Boolean(window.__held) && r.activeElement === window.__held`);
  assert.equal((await chat()).moment.name, 'write', '没写够久，有一段是闲着测的');
  assert.deepEqual([lost, kept], [[], true], `丢了 ${lost.length} 下，焦点${kept ? '还在' : '没了'}`);
  return `写字时读数条 ${pressed.size} 个按钮和额度页签各按 ${PRESSES} 下没丢，Tab 的焦点还在`;
}

async function step(kind, run, label = '') {
  if (only && !only.includes(kind) && !['准备', '装'].includes(kind)) return;
  const name = kind + label;
  const started = Date.now();
  try {
    const note = await run();
    results.push([name, true, note]);
    console.log(`✓ ${name}  ${((Date.now() - started) / 1000).toFixed(1)}s  ${note ?? ''}`);
  } catch (error) {
    results.push([name, false, error.message]);
    console.log(`✗ ${name}  ${error.message}`);
    await shot(`失败-${name}`).catch(() => {});
    try {
      const now = await stats();
      console.log(`    页面：${JSON.stringify({ skin: now?.skin, focused: now?.state.window.focused, enabled: now?.state.settings?.enabled, parts: now?.parts.map((part) => `${part.id}×${part.mounted}`).join(' '), chats: now?.chats.map((item) => [item.moment.name, item.input, item.feed]) })}`);
      console.log(`    输入框：${await lab.eval(`document.querySelectorAll('.native-chat-composer-card').length`)} 个，字：${JSON.stringify(await line())}`);
    } catch (thrown) { console.log(`    页面看不了：${thrown.message}`); }
    try { console.log(fs.readFileSync(path.join(lab.config, SLUG, 'daemon.log'), 'utf8').trim().split('\n').slice(-8).map((text) => `    ${text}`).join('\n')); } catch {}
    if (['准备', '装'].includes(name)) throw new Error('开头就没起来，后面不用跑了');
  }
}

/** 一段时间里我们画了几帧，循环停了没有。 */
async function quiet(ms) {
  const before = await stats();
  await wait(ms);
  const after = await stats();
  return { frames: after.frames - before.frames, running: after.running };
}

try {
  await step('准备', async () => {
    await lab.startScreen();
    await lab.startOrca();
    await lab.openChat();
    return lab.eval('window.api.updater?.getVersion?.() ?? ""').catch(() => '');
  });
  const filesBefore = fs.readdirSync(lab.config).sort();
  const pageBefore = await lab.eval('JSON.stringify({ sheets: document.adoptedStyleSheets.length })');
  await lab.eval(WATCH);

  await step('装', async () => {
    await reinstall(BENCH, probeReady);
    await until('皮肤挂上', async () => (await stats()).skin === 'paper' && await mounted('line') === 1);
    assert.ok(fs.existsSync(path.join(lab.config, 'autostart', `${STARTUP_BASENAME}.desktop`)));
    await shot('装好');
    return await line();
  });

  await step('自检', async () => {
    const { code, out } = await lab.cli('check');
    assert.equal(code, 0, out);
    assert.match(out, /✓ 会话流真的在来数据/);
    return `${out.match(/✓/g).length} 项对得上，${(out.match(/–/g) ?? []).length} 项这一刻看不了`;
  });

  await step('时刻', async () => {
    const seen = [];
    const crowd = [];
    const watch = (async () => {
      for (;;) {
        const all = await stats().catch(() => null);
        const now = all?.chats[0]?.moment.name;
        if (now && now !== seen.at(-1)) seen.push(now);
        const stage = all?.state.agents.list[0]?.state ?? '没人';
        if (all && stage !== crowd.at(-1)) crowd.push(stage);
        if (seen.done || finished) return;
        await wait(40);
      }
    })();
    await lab.say('说几句，3 秒');
    await moment('think', 25_000);
    await moment('write', 25_000);
    await until('速度', async () => (await chat()).speed?.now > 0);
    await shot('出字');
    await moment('done');
    const { context } = await chat();
    assert.ok(context.percent > 0 && context.size === 200000, JSON.stringify(context));
    await moment('idle', 9000);
    await lab.say('请批准，1 秒');
    await moment('wait');
    await until('agent 数跟上', async () => (await stats()).state.agents.waiting === 1);
    assert.equal((await chat()).input.frame, 'prompt');
    assert.match(await line(), /等你批准/);
    await shot('等你批准');
    await lab.click('Allow once');
    await moment('done');
    await lab.say('这次出错，1 秒');
    await moment('fail', 20_000);
    await shot('出错');
    await until('agent 收工离开', async () => (await stats()).state.agents.list.length === 0, { timeoutMs: 20_000 });
    // 假 agent 不会提问，这一种用仿真：往对话里放一张带同样属性的卡片。
    await lab.eval(`(() => { const card = document.createElement('div'); card.id = 'fake-question'; card.setAttribute('data-native-chat-question-card', ''); card.style.cssText = 'height:60px'; document.querySelector('[data-native-chat-root]').append(card); })()`);
    await until('等你回答（仿真）', async () => { const { moment: now, input } = await chat(); return now.name === 'wait' && now.ask === 'question' && input.frame === 'prompt'; });
    await lab.eval(`document.getElementById('fake-question').remove()`);
    await until('卡片收走就不等了', async () => (await chat()).moment.name !== 'wait');
    seen.done = true;
    await watch;
    assert.ok(!/think,idle,think/.test(seen.join()), `刚发出去时闪了一下空闲：${seen}`);
    for (const stage of ['start', 'work', 'wait', 'done', 'leave']) assert.ok(crowd.includes(stage), `名单里没出现过 ${stage}：${crowd}`);
    return `${seen.join(' → ')}；名单 ${crowd.join(' → ')}`;
  });

  await step('切走再切回来', async () => {
    const tree = () => lab.eval(`document.querySelector('[data-tab-group-strip-id]')?.dataset.worktreeId`);
    const home = await tree();
    try {
      await lab.visit('back');
      await until('新工作区', async () => ![home, undefined].includes(await tree()));
      await wait(1000); // 工作区刚打开还在排版，这时弹出的菜单会被它收掉
      const tabs = () => lab.eval(`[...document.querySelectorAll('[data-tab-id^="structured-agent-session-"]')].map((n) => n.dataset.tabId)`);
      const open = async (count) => { await lab.newChat(); await until('多一个对话', async () => (await tabs()).length >= count && (await chat())?.feed === 'live', { timeoutMs: 25_000 }); };
      await open(1);
      const [first] = await tabs();
      await open(2);
      const go = async (id) => { await lab.click(`css:[data-tab-id="${id}"]`); await until('切过去', async () => id.endsWith((await chat())?.chat?.id ?? '没有')); };
      const second = (await tabs()).find((id) => id !== first);
      await go(first);
      // Orca 1.4.322 切标签时换会话号，切工作区时整个拆掉，都从头来；只藏不拆的那种用仿真：把对话整个藏起来再放出来。
      const hide = (yes) => lab.eval(`document.querySelector('[data-native-chat-root]').parentElement.style.display = '${yes ? 'none' : ''}'`);
      const ways = { 切到别的标签: [() => go(second), () => go(first)], '只是藏起来（仿真）': [() => hide(true), async () => { await hide(false); await until('又看得见了', chat); }] };
      for (const [name, [leave, back]] of Object.entries(ways)) {
        await lab.say('直接写 3 秒，写完再想');
        await moment('write', 25_000);
        await leave();
        await wait(5000); // 这时它已经停笔，在想
        await back();
        const seen = new Set();
        for (const end = Date.now() + 2000; Date.now() < end; await wait(50)) seen.add((await chat()).moment.name);
        assert.deepEqual([...seen], ['think'], `${name}：切走时它在写，回来时它在想`);
        await moment('done', 25_000);
      }
    } finally { await lab.visit(home); }
    await until('回到原来的工作区', async () => await tree() === home);
    return '写到一半切走，它停笔去想了再切回来，显示在想；想完显示做完';
  });

  await step('取数', async () => {
    // 刚从别的工作区切回来那一下，Orca 自己的快照还在变，等它稳下来再问。
    await until('快照没变时只回一句，不把整份再发一遍', async () => String(JSON.parse(await lab.eval(`(async () => {
      const ask = async (afterSnapshotId) => (await window.api.runtime.call({ method: 'worktree.ps', params: { limit: 200, afterSnapshotId } })).result;
      const first = await ask(null); const again = await ask(first.snapshotId);
      return JSON.stringify([Array.isArray(first.worktrees), 'worktrees' in again]);
    })()`))) === 'true,false', { timeoutMs: 5000 });
    // 额度用编造的数据：本机起一个小接口，当作用户自己配的来源。
    const readAt = Date.now() - 120_000;
    const server = http.createServer((_req, res) => res.end(JSON.stringify({ providers: [{ provider: 'claude', readAt, windows: [{ name: 'session', used: 85, resetsAt: Date.now() + 3600_000 }, { name: 'weekly', used: 12, resetsAt: Date.now() + 86_400_000 }] }] })));
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    try {
      const { code, out } = await lab.cli('quota-url', `http://127.0.0.1:${server.address().port}/`);
      assert.equal(code, 0, out);
      const quota = await until('额度到了页面', async () => (await stats()).state.quota.list.find((item) => item.provider === 'claude'));
      assert.deepEqual(quota.windows.map((slot) => [slot.name, slot.used, slot.at, slot.from]), [['session', 85, readAt, 'measured'], ['weekly', 12, readAt, 'measured']]);
    } finally {
      server.close();
      await lab.cli('quota-url', 'off');
    }
    return '快照没变只回一句；自己配的额度接口一路通到页面（数据是编的）';
  });

  await step('换皮肤', async () => {
    // 先摆好现场：写到一半的草稿、选中一段、对话往上翻一点。
    const tall = () => lab.eval(`[...document.querySelectorAll('[data-native-chat-root] *')].some((n) => n.scrollHeight > n.clientHeight + 40 && /auto|scroll/.test(getComputedStyle(n).overflowY) && !n.closest('[data-composer-field]'))`);
    for (let i = 0; i < 4 && !await tall(); i += 1) { await lab.say('垫几行，3 秒'); await moment('done', 30_000); await moment('idle', 9000); }
    await lab.type('写到一半的草稿，别动它');
    for (let i = 0; i < 4; i += 1) for (const type of ['keyDown', 'keyUp']) await lab.page.send('Input.dispatchKeyEvent', { type, key: 'ArrowLeft', code: 'ArrowLeft', windowsVirtualKeyCode: 37, modifiers: 8 });
    const scene = `(() => {
      const editor = document.querySelector('[data-composer-field] [contenteditable=true]');
      const pick = getSelection();
      const scroller = [...document.querySelectorAll('[data-native-chat-root] *')].find((n) => n.scrollHeight > n.clientHeight + 40 && /auto|scroll/.test(getComputedStyle(n).overflowY) && !editor.contains(n));
      if (scroller && !window.__scrolled) { scroller.scrollTop = 40; window.__scrolled = true; }
      return JSON.stringify({ text: editor.innerText, picked: String(pick), at: [pick.anchorOffset, pick.focusOffset], focused: editor.contains(document.activeElement), top: scroller ? Math.round(scroller.scrollTop) : null });
    })()`;
    await lab.eval(scene);
    await wait(500);
    const before = await lab.eval(scene);
    assert.match(before, /"picked":".{4}"/, before);
    assert.match(before, /"top":40/, before);
    await lab.page.send('Performance.enable');
    // 每一帧都看一眼：线这个部件有没有哪一帧不在。
    await lab.eval(`(() => { const seen = window.__gap = { frames: 0, missing: 0 }; const look = () => { if (seen.stop) return; seen.frames += 1; if (!document.querySelector('[${DOM_ATTR}="line"]')) seen.missing += 1; seen.id = requestAnimationFrame(look); }; look(); })()`);
    // 比之前先等一次性的定时器走完，不然碰巧赶上一个，前后就对不上。真漏了的不会走完，会等到超时报错。
    const settled = () => until('一次性的定时器都走完', async () => { const now = await footprint(); return !now.timers.includes('setTimeout') && now; });
    const times = [];
    let first;
    for (let i = 0; i < 20; i += 1) {
      const id = i % 2 ? 'paper' : 'ink';
      times.push(await lab.eval(`new Promise((done, fail) => {
        const began = performance.now();
        const root = document.querySelector('[${DOM_ATTR}="chooser"]').shadowRoot;
        // 用程序点，不抢焦点；真人用鼠标点按钮时，部件自己拦住抢焦点。
        root.querySelector('[data-id="${id}"]').click();
        const look = () => { if (globalThis[Symbol.for(${JSON.stringify(PAGE_KEY)})].stats().skin === '${id}') done(performance.now() - began); else if (performance.now() - began > 5000) fail(new Error('没换成 ${id}')); else setTimeout(look, 5); };
        look();
      })`));
      if (i === 1) { await wait(300); first = await settled(); }
      if (i === 2) await shot('皮肤-墨');
      if (i === 3) await shot('皮肤-纸');
    }
    // 还在漫开时，用鼠标又点了另一套：停在后点的那套，下面这些照样一样不能动。
    await still();
    for (let i = 0; i < 3; i += 1) {
      await press('chooser', '[data-id="ink"]');
      await spreading();
      await wait(120 * i); // 漫到不同的地方再点
      assert.equal((await stats()).spreading, true);
      await press('chooser', '[data-id="paper"]');
      await wearing('paper');
      await still();
      const now = await stats();
      assert.deepEqual([now.skin, now.parts.filter((part) => part.brokenHere || part.failed).length], ['paper', 0]);
    }
    await wait(300);
    const last = await settled();
    const gap = await lab.eval('__gap.stop = true, __gap');
    assert.equal(await lab.eval(scene), before, '草稿、选区、光标或滚动位置动了');
    assert.equal(gap.missing, 0, `有 ${gap.missing} 帧没画线`);
    for (const key of ['hosts', 'sheets', 'styles', 'timers', 'urls', 'canvases']) assert.equal(last[key], first[key], `${key}：${first[key]} → ${last[key]}`);
    assert.ok(last.listeners - first.listeners <= 4, `监听 ${first.listeners} → ${last.listeners}`);
    assert.ok(last.nodes - first.nodes <= 60, `节点 ${first.nodes} → ${last.nodes}`);
    await lab.eval(`document.querySelector('[data-composer-field] [contenteditable=true]').focus()`);
    for (const [key, code] of [['a', 65], ['Backspace', 8]]) for (const type of ['keyDown', 'keyUp']) await lab.page.send('Input.dispatchKeyEvent', { type, key, code: key === 'a' ? 'KeyA' : key, windowsVirtualKeyCode: code, modifiers: key === 'a' ? 2 : 0 });
    const records = fs.readFileSync(path.join(lab.config, SLUG, 'daemon.log'), 'utf8').match(/页面里用了 .*/g).slice(-20);
    const inside = [...fs.readFileSync(path.join(lab.config, SLUG, 'daemon.log'), 'utf8').matchAll(/页面里用了 ([\d.]+) 毫秒/g)].slice(-20).map((m) => Number(m[1])).sort((x, y) => x - y);
    // 对不上一秒时把每一次的分段都列出来：点到换好 / 后台前后 / 页面里换的那一下，再加当时机器有多忙。
    assert.ok(Math.max(...times) < 1000, `超过一秒（负载 ${os.loadavg()[0].toFixed(1)}，${os.cpus().length} 核）：\n${times.map((x, i) => `      ${Math.round(x)} ← ${records[i]}`).join('\n')}`);
    const sorted = [...times].sort((x, y) => x - y);
    return `20 次，外加 3 次漫到一半又点另一套；从点到换好中间值 ${sorted[10].toFixed(0)} 毫秒，最慢 ${sorted.at(-1).toFixed(0)}；其中真正换的那一下 ${inside[10]}，最慢 ${inside.at(-1)}；机器负载 ${os.loadavg()[0].toFixed(1)}（${os.cpus().length} 核）；${gap.frames} 帧里 0 帧空白；监听 ${first.listeners}→${last.listeners}，节点 ${first.nodes}→${last.nodes}`;
  });

  /** 发送键现在在哪、挪没挪、真的点得到吗。 */
  const key = async () => JSON.parse(await lab.eval(`JSON.stringify((() => {
    const root = document.querySelector('[data-native-chat-root]');
    const button = root.querySelector('[data-composer-field] [class~="group/toolbar"] > :last-child > :last-child button');
    if (!button) return { bent: root.hasAttribute('${DOM_ATTR}-bend'), gone: true };
    const b = button.getBoundingClientRect(); const frame = root.querySelector('.native-chat-composer-card').getBoundingClientRect();
    const at = [b.x + b.width / 2, b.y + b.height / 2]; const inside = at[0] > 0 && at[1] > 0 && at[0] < innerWidth && at[1] < innerHeight;
    return { bent: root.hasAttribute('${DOM_ATTR}-bend'), at, off: Math.round(b.top - frame.top), inside, hit: inside && button.contains(document.elementFromPoint(...at)), top: inside ? (({ tagName, id, className }) => [tagName, id, String(className).slice(0, 60)].join(' '))(document.elementFromPoint(...at)) : null, text: root.querySelector('[data-composer-field] [contenteditable=true]').innerText, vars: /--${SLUG}-(send|inset)/.test(root.getAttribute('style') ?? '') };
  })())`));
  const bentAs = (what, check) => until(what, async () => { const now = await key(); return check(now) && now; }, { timeoutMs: 6000 }).catch(async () => { throw new Error(`等不到：${what}，现在 ${JSON.stringify(await key())}`); });
  /** 用鼠标真的点一下发送键，看话发没发出去。 */
  const sendByMouse = async (why) => {
    const now = await bentAs(`${why}：能点到`, (state) => state.hit);
    await lab.point(...now.at);
    await until(`${why}：发出去了`, async () => ['think', 'write'].includes((await chat())?.moment.name), { timeoutMs: 8000 });
  };

  await step('挪发送键', async () => {
    await calm();
    assert.equal((await lab.cli('skin', 'paper')).code, 0);
    await wait(900);
    const home = await key();
    assert.equal(home.bent, false);
    assert.equal((await lab.cli('skin', 'ink')).code, 0);
    await bentAs('挪到右上角', (now) => now.bent && now.off === -16);
    await lab.type('挪过以后，5 秒');
    await sendByMouse('挪过以后');
    await shot('挪发送键');
    const stop = await bentAs('停止键也点得到', (now) => now.bent && now.hit);
    await lab.point(...stop.at);
    await until('点停止键停下来了', async () => (await chat()).input.button !== 'stop', { timeoutMs: 3500 });
    await calm();
    // 写了好几行，输入框变高，键要跟着上去
    await lab.type('第一行');
    for (let i = 0; i < 4; i += 1) { for (const type of ['keyDown', 'keyUp']) await lab.page.send('Input.dispatchKeyEvent', { type, key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, modifiers: 8, ...(type === 'keyDown' ? { text: '\r' } : {}) }); await lab.commit(`第 ${i + 2} 行，1 秒`); }
    const tall = await bentAs('输入框变高后还在右上角', (now) => now.bent && now.off === -16 && now.text.split('\n').length >= 5);
    assert.ok(tall.at[1] < home.at[1] - 100, `没跟着上去：${tall.at}`);
    await sendByMouse('好几行');
    await calm();
    // 批准卡片出来：没有发送键；收走以后回到挪过的地方
    await lab.say('请批准，1 秒');
    await moment('wait');
    assert.equal((await stats()).chats[0].place.bent, false);
    await lab.click('Allow once');
    await moment('done');
    await bentAs('批准完又挪回去', (now) => now.bent && now.off === -16);
    // 我们自己的面板开着：键不动，面板盖在它上面
    await lab.type('开着面板'); // 空着时发送键本来就不接鼠标，看不出有没有被盖住
    await press('gauges', '.model');
    assert.equal(await panel(), 'models');
    await wait(500);
    await shot('面板和发送键');
    const box = await inside('models', `(r) => { const b = r.querySelector('[role=dialog]').getBoundingClientRect(); return [b.left, b.top, b.right, b.bottom]; }`);
    const beneath = await key();
    const over = beneath.at[0] > box[0] && beneath.at[0] < box[2] && beneath.at[1] > box[1] && beneath.at[1] < box[3];
    assert.deepEqual([beneath.bent, beneath.off, beneath.hit], [true, -16, !over], '面板开着时键不该动，也不该露在面板上');
    await lab.key('Escape');
    await until('面板关了', async () => await panel() === null);
    await until('画面也收起来了', () => inside('models', `(r) => r.querySelector('[role=dialog]').hidden`)); // 它晚一帧才收，抢在前头摆回去会又被藏掉
    // 面板已经关了、画面还没淡完，正好盖着键：是我们自己的，键不挪，也不记日志
    const complaints = () => (fs.readFileSync(path.join(lab.config, SLUG, 'daemon.log'), 'utf8').match(/发送键挪过去以后点不到/g) ?? []).length;
    const said = complaints();
    await inside('models', `(r) => { const n = r.querySelector('[role=dialog]'); n.hidden = false; n.style.cssText += ';position:fixed;left:${beneath.at[0] - 60}px;top:${beneath.at[1] - 60}px;width:120px;height:120px;'; }`);
    await lab.commit('，还在淡出');
    await wait(700);
    const fading = await key();
    assert.deepEqual([fading.hit, fading.bent, fading.off, complaints()], [false, true, -16, said], '自己的面板盖着键，不该挪，也不该记日志');
    await inside('models', `(r) => { const n = r.querySelector('[role=dialog]'); n.hidden = true; n.style.cssText = ''; }`);
    await clear();
    // 被别的东西盖住：放回原位，照样发得出去；盖的东西走了再挪过去
    const cover = (css) => lab.eval(`(() => { document.getElementById('cover')?.remove(); const node = document.createElement('div'); node.id = 'cover'; node.style.cssText = 'position:fixed;z-index:99999;background:#800;${css}'; document.body.append(node); })()`);
    const spot = await key();
    await cover(`left:${spot.at[0] - 30}px;top:${spot.at[1] - 40}px;width:60px;height:50px`);
    const back = await bentAs('被盖住就放回原位', (now) => !now.bent);
    assert.deepEqual(back.at.map(Math.round), home.at.map(Math.round), '放回去的位置和 Orca 原来的不一样');
    await lab.type('被盖住也发得出去，1 秒');
    await sendByMouse('被盖住');
    await calm();
    await cover('inset:0');
    await wait(400);
    await lab.eval(`document.getElementById('cover').remove()`);
    await bentAs('盖的走了又挪过去', (now) => now.bent && now.off === -16);
    // 先冒出来、动完才盖住的，中间页面结构没变，也要让开
    await cover(`left:${spot.at[0] - 30}px;top:${spot.at[1] - 240}px;width:60px;height:50px;transition:top 150ms`);
    await wait(60);
    await lab.eval(`document.getElementById('cover').style.top = '${spot.at[1] - 40}px'`);
    await bentAs('慢慢盖上来也放回原位', (now) => !now.bent);
    await lab.eval(`document.getElementById('cover').remove()`);
    await bentAs('走了再挪过去', (now) => now.bent && now.off === -16);
    assert.ok(await lab.eval(`(() => { const [pane, send] = ['pane', 'send'].map((name) => document.querySelector('[data-native-chat-root] > [${DOM_ATTR}] > [${DOM_ATTR}="' + name + '"]')); return Boolean(send.compareDocumentPosition(pane) & Node.DOCUMENT_POSITION_FOLLOWING); })()`), '面板那一层要在发送键上面');
    // Orca 自己的 / 列表盖住它：放回原位；收起以后要自己挪回去，来几次都一样。
    for (let i = 0; i < 3; i += 1) {
      await lab.type('/');
      await bentAs('/ 列表盖住就放回原位', (now) => !now.bent && now.hit);
      await lab.key('Escape');
      await bentAs('列表收起又挪过去', (now) => now.bent && now.off === -16);
      await lab.key('Backspace');
      await wait(150);
    }
    // 各种窗口：不管挪没挪，都要点得到。空着时发送键本来就不接鼠标，先打几个字。
    await lab.type('草稿');
    const notes = [];
    // Orca 自己的“可用更新”在小窗口里会盖住整个输入框，和挪不挪无关，先收起来。
    await lab.eval(`(() => { const style = document.createElement('style'); style.id = 'no-notice'; style.textContent = '[data-slot="card"][data-size="notice"] { display: none !important; }'; document.head.append(style); })()`);
    try {
      for (const [width, height, scale] of [[1000, 640, 1], [1000, 640, 1.5], [1280, 420, 1], [1920, 1200, 1.25]]) {
        await lab.resize(width, height, scale);
        const now = await bentAs(`${width}×${height}@${scale} 点得到`, (state) => state.hit);
        notes.push(`${width}@${scale} ${now.bent ? '挪着' : '原位'}`);
      }
      await lab.resize(700, 560); // 对话只剩一百多宽，再让出一块就没地方打字了
      await bentAs('太窄就不挪', (now) => !now.bent && now.hit);
    } finally { await lab.resize(0); await lab.eval(`document.getElementById('no-notice').remove()`); }
    assert.equal((await lab.cli('skin', 'far')).code, 0);
    await wait(900);
    const far = await key();
    assert.deepEqual([far.bent, far.hit, far.at.map(Math.round)], [false, true, home.at.map(Math.round)], '想挪到窗口外面的，留在原位');
    assert.equal((await lab.cli('skin', 'paper')).code, 0);
    await wait(900);
    const last = await key();
    assert.deepEqual([last.bent, last.vars, last.at], [false, false, home.at], '换走以后一点痕迹都不留');
    return `多行、批准、被盖住、出窗口都点得到；开着面板时${over ? '面板盖住键' : '两边碰不着'}；${notes.join('，')}`;
  });

  await step('漫开', async () => {
    await calm();
    assert.equal((await lab.cli('theme', 'on', '--yes')).code, 0);
    await lab.cli('skin', 'paper');
    await until('纸的颜色到了', () => lab.eval(`document.documentElement.style.getPropertyValue('--background').trim() === '#241c12'`));
    await wait(900);
    // 每一帧记下：我们是哪套、Orca 是哪套颜色、有没有在漫开；同时数清后台回了几次 saved，防 steady 抢在换完前放行。
    await lab.eval(`(() => {
      const suite = globalThis[Symbol.for(${JSON.stringify(PAGE_KEY)})]; const log = window.__frames = []; const colors = { '#241c12': 'paper', '#0d1b2a': 'ink' };
      const realReceive = suite.receive; window.__saved = 0; window.__enough = false;
      suite.receive = (msg) => { if (msg?.saved) window.__saved += 1; return realReceive(msg); };
      window.__restoreReceive = () => { suite.receive = realReceive; delete window.__restoreReceive; };
      window.__ime = []; for (const type of ['compositionstart', 'compositionend']) document.addEventListener(type, () => __ime.push(type), true);
      const look = () => { const now = suite.stats(); log.push([now.skin, colors[getComputedStyle(document.documentElement).getPropertyValue('--background').trim()] ?? '别的', now.spreading, Math.round(performance.now())]); if (!window.__enough) requestAnimationFrame(look); }; look();
    })()`);
    try {
      const frames = async () => JSON.parse(await lab.eval(`(() => { const all = JSON.stringify(__frames); __frames.length = 0; return all; })()`));
      const text = () => lab.eval(`document.querySelector('[data-composer-field] [contenteditable=true]').innerText.trim()`);
      await clear();
      await frames();
      // 1. 颜色和皮肤同一帧变；漫开的 0.68 秒里敲的键都进输入框
      await pick('ink');
      await spreading();
      for (const letter of 'typing') { for (const type of ['keyDown', 'keyUp']) await lab.page.send('Input.dispatchKeyEvent', { type, key: letter, code: `Key${letter.toUpperCase()}`, windowsVirtualKeyCode: letter.toUpperCase().charCodeAt(0), ...(type === 'keyDown' ? { text: letter } : {}) }); await wait(60); }
      const during = (await stats()).spreading;
      await shot('漫开');
      await still();
      await until('后台换完 ink', () => lab.eval('window.__saved >= 1'));
      assert.equal(await text(), 'typing');
      const seen = await frames();
      const odd = seen.filter(([skin, color]) => skin !== color);
      assert.deepEqual(odd, [], '皮肤和 Orca 的颜色不是同一帧变的');
      assert.ok(seen.some(([, , spreading]) => spreading), '没有漫开');
      const span = seen.filter(([, , spreading]) => spreading).map(([, , , at]) => at);
      // 2. 接连点两套，停在后点的那套，颜色也是
      for (const ids of [['paper', 'ink'], ['paper', 'ink', 'paper'], ['ink', 'paper']]) { // 挨着点，中间只隔一两帧
        const target = (await lab.eval('window.__saved')) + ids.length;
        // 换皮肤会拆掉旧 chooser 再挂新的，每下都现找当前那一个，不能把旧 shadowRoot 留在循环外。
        await lab.eval(`(async () => { for (const id of ${JSON.stringify(ids)}) { document.querySelector('[${DOM_ATTR}="chooser"]').shadowRoot.querySelector('[data-id="' + id + '"]').click(); await new Promise((done) => setTimeout(done, 40)); } })()`);
        await steady(ids.at(-1), target);
        assert.deepEqual((await stats()).parts.filter((part) => part.brokenHere || part.failed || (part.id === 'line' && !part.mounted)).map((part) => part.id), []);
      }
      const target = (await lab.eval('window.__saved')) + 4;
      await pick('ink'); await pick('paper'); await pick('ink'); await pick('paper');
      await steady('paper', target);
      const { skin, state, parts } = await stats();
      assert.deepEqual([skin, state.settings.skin, state.skins.current, state.skins.error], ['paper', 'paper', 'paper', null]);
      assert.deepEqual(parts.filter((part) => part.brokenHere || part.failed).map((part) => part.id), [], '素材被提前放掉，部件会坏');
      assert.equal((await frames()).at(-1)[1], 'paper');
      // 3. 正在用输入法选字：没上屏的字还在，照样定得下来；这时不漫开
      await clear();
      await lab.eval('__ime.length = 0');
      await lab.compose('ni');
      await lab.compose('nihao');
      await frames();
      await pick('ink');
      await wearing('ink');
      await wait(500);
      assert.deepEqual([await text(), await lab.eval('__ime.join()')], ['nihao', 'compositionstart'], '选到一半的字被打断了');
      const typed = (await frames()).filter(([skinNow, color, spreading]) => spreading || skinNow !== color);
      assert.deepEqual(typed, [], '选字时该直接换，颜色也要一起');
      await lab.commit('你好');
      assert.equal(await text(), '你好');
      // 漫开的当口才开始选字，也不受影响
      await clear();
      await pick('paper');
      await spreading();
      await lab.compose('zai');
      await wait(150);
      await lab.compose('zaijian');
      await still();
      assert.equal(await text(), 'zaijian');
      await lab.commit('再见');
      assert.equal(await text(), '再见');
      await clear();
      // 4. 静止：直接换
      await lab.cli('set', 'motion', 'still');
      await frames();
      await pick('ink');
      await wearing('ink');
      await wait(300);
      assert.ok((await frames()).every(([skinNow, color, spreading]) => !spreading && skinNow === color));
      await lab.cli('set', 'motion', 'lively');
      assert.equal(await lab.eval(`document.documentElement.style.getPropertyValue('--background').trim()`), '#0d1b2a');
      await lab.cli('skin', 'plain');
      await wait(900);
      assert.equal((await lab.cli('theme', 'off')).code, 0);
      return `${seen.length} 帧里皮肤和 Orca 的颜色没有一帧不一样；漫开 ${span.at(-1) - span[0]} 毫秒，${during ? '一直在漫时' : '其间'}敲的 6 个键都在；连点几轮都停在最后那套；拼音没断`;
    } finally {
      await lab.eval('window.__enough = true; window.__restoreReceive?.()').catch(() => {});
    }
  });

  await step('漫开时点', async () => {
    // 浏览器拍旧样子的那几十毫秒里，鼠标点谁都算在 <html> 头上。把这一段拉长，三种时机各真的点一次发送键。
    await calm();
    await lab.cli('skin', 'paper');
    await wait(900);
    await lab.eval(`(() => { const real = document.startViewTransition.bind(document); window.__hold = false; window.__swapped = false; document.startViewTransition = (fn) => real(async () => { fn(); window.__swapped = true; if (window.__hold) await new Promise((done) => { window.__release = done; }); }); window.__clicks = []; window.addEventListener('click', (event) => { if (event.composedPath()[0] !== document.documentElement) __clicks.push(event.isTrusted); }); })()`);
    const mouse = (type, [x, y]) => lab.page.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 });
    const notes = [];
    // 拍没拍完由测试说了算：hold 是先不拍完，release 是哪一步之后放行
    for (const [i, [why, release, trusted]] of [['整下都在拍照时', 'up', false], ['拍照时按下、拍完才松手', 'down', false], ['正在漫开', 'swap', true]].entries()) {
      const pass = async (now) => { if (now !== release) return; await lab.eval('window.__release?.()'); if (now !== 'up') await until('拍完了，鼠标点得到', async () => (await key()).hit, { timeoutMs: 3000, everyMs: 5 }); };
      await lab.type(`${why}，1 秒`);
      await lab.eval(`window.__hold = ${release !== 'swap'}; window.__release = null; window.__swapped = false; __clicks.length = 0`);
      await lab.eval(`(() => { document.querySelector('[${DOM_ATTR}="chooser"]').shadowRoot.querySelector('[data-id="${i % 2 ? 'paper' : 'ink'}"]').click(); __clicks.length = 0; })()`);
      await until('换上了', () => lab.eval('window.__swapped'), { timeoutMs: 8000, everyMs: 5 });
      await pass('swap');
      const { at, hit } = await key();
      assert.equal(hit, release === 'swap', `${why}：按下时该不该点得到，和想测的对不上`);
      await mouse('mousePressed', at);
      await pass('down');
      await mouse('mouseReleased', at);
      assert.equal((await stats()).spreading, true, `${why}：松手前就漫完了，没测到`);
      await pass('up');
      await until(`${why}：点发送键，发出去了`, async () => ['think', 'write'].includes((await chat()).moment.name), { timeoutMs: 6000 });
      assert.deepEqual(await lab.eval('__clicks'), [trusted], `${why}：该正好点中一下`);
      assert.equal(await focused(), '输入框', `${why}：焦点该还在输入框`);
      notes.push(why);
      await still();
      await calm();
    }
    await lab.eval('delete document.startViewTransition');
    return `${notes.join('、')}，点发送键都发得出去，不多不少一下`;
  });

  await step('输入框里外', async () => {
    // 挪发送键要去掉输入框的裁切。同样的内容，挪和不挪各量一遍，除了发送键那一排，每样东西都要在原来的地方。
    // 左边栏的工作区名单也是 listbox，里面“1分钟”这种字自己会变，不算。
    const measure = () => lab.eval(`(() => {
      const field = document.querySelector('[data-composer-field]'); const card = field.querySelector('.native-chat-composer-card'); const edge = card.getBoundingClientRect();
      const lists = [...document.querySelectorAll('[role=listbox], [role=menu]')].filter((n) => !n.closest('[${DOM_ATTR}], ${ANCHORS.sidebar.css}')); const out = [];
      for (const n of [...field.querySelectorAll('*'), ...lists.flatMap((list) => [list, ...list.querySelectorAll('*')])]) {
        const b = n.getBoundingClientRect();
        if (!b.width || !b.height || n.closest('[class~="group/toolbar"] > :last-child') || n.parentElement.closest('[contenteditable=true]') || getComputedStyle(n).visibility === 'hidden') continue;
        const cut = card.contains(n) && (b.left < edge.left - 1 || b.top < edge.top - 1 || b.right > edge.right + 1 || b.bottom > edge.bottom + 1);
        out.push([n.tagName, ...[b.x, b.y, b.width, b.height].map(Math.round), cut ? '伸出框外' : ''].join(' '));
      }
      return out;
    })()`);
    const bent = () => lab.eval(`document.querySelector('[data-native-chat-root]').hasAttribute('${DOM_ATTR}-bend')`);
    const editor = (expression) => lab.eval(`((n) => ${expression})(document.querySelector('[data-composer-field] [contenteditable=true]'))`);
    const dropping = () => lab.eval(`[...document.querySelectorAll('p, span, div')].some((n) => !n.children.length && n.getClientRects().length && /拖放以附加/.test(n.textContent))`);
    const seen = {};
    for (const skin of ['plain', 'ink']) {
      assert.equal((await lab.cli('skin', skin)).code, 0);
      await still();
      await wait(400);
      await clear();
      const take = async (name) => { await wait(400); (seen[name] ??= []).push({ all: await measure(), bent: await bent() }); };
      await take('空着');
      await lab.commit('/'); await take('/ 列表'); await lab.key('Escape'); await clear();
      await lab.commit('@'); await take('@ 列表'); await lab.key('Escape'); await clear();
      await lab.commit('这是很长的一段话，一直写到很多行才算完。'.repeat(40)); await take('很长的字');
      const at = await editor('[n.getBoundingClientRect().x + 80, n.getBoundingClientRect().y + 30]');
      const top = await editor('n.scrollTop');
      assert.ok(await editor('n.scrollHeight > n.clientHeight + 40') && top > 0, '长文字该在框里滚');
      await lab.page.send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: at[0], y: at[1], deltaX: 0, deltaY: -60 });
      await until('滚轮滚得动', async () => await editor('n.scrollTop') < top, { timeoutMs: 3000 });
      await clear();
      await lab.eval(`(async () => { const board = new OffscreenCanvas(320, 200); board.getContext('2d').fillRect(0, 0, 320, 200); const data = new DataTransfer(); data.items.add(new File([await board.convertToBlob()], 'pic.png', { type: 'image/png' })); const n = document.querySelector('[data-composer-field] [contenteditable=true]'); n.focus(); n.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true })); })()`);
      const drop = '[data-composer-field] button[aria-label="移除附件"]';
      await until('图贴上了', () => lab.eval(`Boolean(document.querySelector('${drop}'))`), { timeoutMs: 5000 });
      await take('贴了图');
      const file = path.join(lab.dir, 'tmp', 'note.txt');
      fs.writeFileSync(file, 'hello\n');
      const spot = await editor('[n.getBoundingClientRect().x + 80, n.getBoundingClientRect().y + 12]');
      for (const type of ['dragEnter', 'dragOver', 'dragOver']) await lab.page.send('Input.dispatchDragEvent', { type, x: spot[0], y: spot[1], data: { items: [], files: [file], dragOperationsMask: 1 } });
      await until('拖文件的提示出来了', dropping, { timeoutMs: 3000 });
      await take('拖文件');
      await lab.page.send('Input.dispatchDragEvent', { type: 'dragCancel', x: spot[0], y: spot[1], data: { items: [], files: [], dragOperationsMask: 1 } });
      for (const type of ['dragleave', 'dragend', 'drop']) await editor(`n.dispatchEvent(new DragEvent('${type}', { bubbles: true, cancelable: true, dataTransfer: new DataTransfer() }))`);
      await until('提示收起来了', async () => !(await dropping()), { timeoutMs: 3000 });
      await lab.eval(`document.querySelector('${drop}').click()`);
      await until('图拿掉了', () => lab.eval(`!document.querySelector('${drop}')`), { timeoutMs: 3000 });
      await clear();
    }
    for (const [name, [plain, ink]] of Object.entries(seen)) {
      assert.deepEqual(ink.all, plain.all, `${name}：位置或裁切变了`);
      assert.deepEqual([plain.bent, ink.bent], [false, !name.includes('列表')], `${name}：该挪没挪，或该让没让`);
    }
    assert.ok(seen['贴了图'][1].all.length > seen['空着'][1].all.length && seen['/ 列表'][1].all.length > seen['空着'][1].all.length);
    return Object.entries(seen).map(([name, [plain]]) => `${name} ${plain.all.length} 样`).join('、') + '，位置和裁切都和原来一样';
  });

  await step('八个部件', async () => {
    assert.equal((await lab.cli('skin', 'plain')).code, 0);
    await until('八个都挂上', async () => (await stats()).parts.filter((part) => PARTS.includes(part.id)).every((part) => part.mounted === 1), { timeoutMs: 8000 });
    // 五个时刻加出错，看画出来的那一行字，不是看状态。
    const seen = [];
    const look = async () => { const text = await inside('scene', `(r) => r.querySelector('.words').textContent`); const now = /now=(\w+)/.exec(text)?.[1]; if (now && now !== seen.at(-1)) seen.push(now); return now; };
    const go = (name) => until(`画出 ${name}`, async () => await look() === name, { timeoutMs: 15_000, everyMs: 40 });
    await calm();
    await lab.say('请批准，1 秒');
    for (const name of ['think', 'wait']) await go(name);
    assert.equal(await mounted('send'), 0, '等批准时没有发送键，这个部件该撤掉');
    assert.equal(await mounted('gauges'), 0, '等批准时没有工具栏，读数条该撤掉');
    await shot('八个部件-等批准');
    await lab.click('Allow once');
    for (const name of ['write', 'done', 'idle']) await go(name);
    await lab.say('这次出错，1 秒');
    await go('fail');
    await until('发送键和读数条回来', async () => await mounted('send') === 1 && await mounted('gauges') === 1);
    await shot('八个部件');
    // 速率只在写字时有，写完就拿掉；平均值留给额度面板。
    const rate = () => inside('gauges', `(r) => r.querySelector('.speed')?.textContent ?? null`);
    await calm();
    assert.equal(await rate(), null, '没在写，不该有速率');
    await lab.say('直接写 3 秒');
    const live = await until('写的时候有速率', async () => { const text = await rate(); return /^\d+ token/.test(text ?? '') && text; });
    await shot('读数条-在写');
    await go('done');
    await until('写完速率就没了', async () => await rate() === null, { timeoutMs: 600 });
    assert.ok((await chat()).speed.average > 0, '平均值还要给额度面板');
    await shot('读数条-写完');
    return `${seen.join(' → ')}；写时 ${live}，写完没有`;
  });

  const tryPanels = async (skin) => {
    assert.equal((await lab.cli('skin', skin)).code, 0, `换不上 ${skin}`);
    await calm();
    await lab.say('说几句，4 秒');
    // 单跑这一步时 agent 才刚起，模型表没到之前点模型开的是 Orca 自己的菜单。
    await until('模型表', async () => (await chat()).options?.models.length >= 5, { timeoutMs: 20_000 });
    await until('在忙', async () => ['think', 'write'].includes((await chat()).moment.name));
    // 上一套按过停，Orca 换了进程，开工零点几秒以后强度才报上来，那一下读数条会把模型按钮推开。等它报了再点。
    await until('强度也报上来了', async () => (await chat()).options.effort !== null);
    await wait(200);
    await press('gauges', '.model');
    assert.deepEqual([await panel(), await focused()], ['models', 'models']);
    await lab.key('Escape');
    await until('面板关了，焦点回输入框', async () => await panel() === null && await focused() === '输入框');
    assert.ok(['think', 'write'].includes((await chat()).moment.name), 'Esc 只该关面板，不该停掉它');
    await press('gauges', '.model');
    await press('gauges', '.model');
    assert.equal(await panel(), null, '再点一下是关');
    // 真人也会赶上那一下：按下以后，后面的强度变宽，把模型推开、自己垫到鼠标底下。这时松手，这一下还得算在模型头上。
    // 测试皮肤把模型排在最后，推不动它，就不试。
    const widen = (px) => inside('gauges', `(r) => { const n = r.querySelector('.model').nextElementSibling; if (n) n.style.paddingLeft = '${px}'; return Boolean(n); }`);
    const at = await inside('gauges', `(r) => { const b = r.querySelector('.model').getBoundingClientRect(); return [b.x + b.width / 2, b.y + b.height / 2]; }`);
    const mouse = (type) => lab.page.send('Input.dispatchMouseEvent', { type, x: at[0], y: at[1], button: 'left', clickCount: 1 });
    await mouse('mousePressed');
    const moved = await widen('120px');
    await wait(60);
    await mouse('mouseReleased');
    await widen('');
    await until(`按下以后${moved ? '按钮被推开' : '按钮没动'}，这一下也算`, async () => await panel() === 'models', { timeoutMs: 1000 });
    await lab.key('Escape');
    await until('又关了', async () => await panel() === null && await focused() === '输入框');
    await press('gauges', '.model');
    await press('settings', '.entry');
    assert.equal(await panel(), 'settings', '同一时间只开一个');
    await lab.point(...await until('面板外面的空地方', outside));
    await until('点外面也关，焦点回输入框', async () => await panel() === null && await focused() === '输入框');
    // 键盘：上下左右、直接打字搜
    await press('gauges', '.model');
    const path_ = [await aim('models')];
    for (const key of ['ArrowDown', 'ArrowRight', 'ArrowLeft', 'ArrowUp']) {
      await lab.key(key);
      // 画得重的皮肤一帧不止 60 毫秒；走不动的方向等一会儿就算了。
      await until('停的地方变了', async () => await aim('models') !== path_.at(-1), { timeoutMs: 600 }).catch(() => {});
      path_.push(await aim('models'));
    }
    assert.ok(new Set(path_).size >= 3, `方向键没走动：${path_}`);
    await lab.key('Escape');
    await calm();
    // 下面这几样都在 agent 写字时测：速率每半秒变一次，画法要是把按钮重建，点击和焦点就会丢。额度用编造的。
    // DeepSeek 故意报两份，差一点点，一份是 Orca 那种、一份是网关的，面板里只该有一页。
    const server = http.createServer((_req, res) => {
      const [readAt, resetsAt] = [Date.now() - 60_000, Date.now() + 3600_000];
      res.end(JSON.stringify({
        providers: [
          ...['codex', 'antigravity', 'claude'].map((provider, i) => ({ provider, readAt, windows: [{ name: 'session', used: 20 + i, resetsAt }] })),
          { provider: 'cursor', readAt, windows: [{ name: 'monthly', used: 0, resetsAt: resetsAt + 9 * 86_400_000 }] },
          { provider: 'deepseek', readAt: readAt - 600_000, balance: { amount: 1002.1, currency: 'CNY' } },
        ],
        quotas: { magpie_providers: [['deepseek', 1001.75, 'CNY'], ['hapi', 57.5, 'USD']].map(([id, balance_value, currency]) => ({ id, kind: 'balance', windows: [], balance_value, currency, cost_7d_actual: 1.98, cost_7d_currency: 'USD', read_at: new Date(readAt).toISOString() })) },
      }));
    });
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    let steady;
    try {
      assert.equal((await lab.cli('quota-url', `http://127.0.0.1:${server.address().port}/`)).code, 0);
      await until('七份额度并成六页', async () => { const { list, pages } = (await stats()).state.quota; return list.length >= 7 && pages.length === 6; });
      await press('gauges', '[data-open=quota]');
      // 六页排得下一行，顺序是定的，翻页时谁也不挪窝
      const row = () => inside('quota', `(r) => [...r.querySelectorAll('[role=tab]')].map((n) => { const b = n.getBoundingClientRect(); return [n.getAttribute('aria-label') ?? n.innerText, Math.round(b.left), Math.round(b.top)]; })`);
      const before = await until('面板滑到位', async () => { const seen = await row(); await wait(120); return String(await row()) === String(seen) && seen; });
      if (skin !== 'paper') {
        assert.deepEqual(before.map(([name]) => name), ['Claude', 'Codex', 'Antigravity', 'DeepSeek', 'Hapi', 'Cursor']);
        assert.equal(new Set(before.map(([, , top]) => top)).size, 1, `页签不在一行：${before}`);
        for (const { ids: [id] } of (await stats()).state.quota.pages) {
          await press('quota', `[role=tab][data-pick="${id}"]`);
          assert.deepEqual(await row(), before, `翻到 ${id}，页签挪了位置`);
        }
      }
      await press('quota', '[role=tab][data-pick="local|deepseek"]');
      await until('余额那一页', async () => /余额[^]*¥1,001\.75[^]*7 天花了[^]*\$1\.98|¥1,001\.75[^]*余额[^]*7 天花了[^]*\$1\.98/.test(await inside('quota', `(r) => r.querySelector('[role=dialog]').innerText`)), { timeoutMs: 3000 });
      await wait(shots ? 1500 : 0); // 表盘走到位再拍
      await shot(`余额-${skin}`);
      await lab.key('Escape');
      await until('额度面板关了', async () => await panel() === null);
      await lab.say('直接写 90 秒');
      await moment('write');
      // 关上再开都从头来：搜过的字、键盘停过的地方不留着
      const opened = async (id) => [await inside(id, `(r) => r.querySelector('input')?.value ?? null`), await aim(id)];
      const again = {
        models: [['gauges', '.model'], () => lab.page.send('Input.insertText', { text: 'opus' })],
        effort: [['gauges', '.effort'], () => lab.key('ArrowUp')],
        settings: [['settings', '.entry'], () => lab.key('ArrowDown')],
      };
      for (const [id, [button, touch]] of Object.entries(again)) {
        await press(...button);
        const fresh = await opened(id);
        await touch();
        await until(`${id} 里动过了`, async () => String(await opened(id)) !== String(fresh));
        await lab.key('Escape');
        await until(`${id} 关了`, async () => await panel() === null);
        await press(...button);
        assert.deepEqual([await panel(), await opened(id)], [id, fresh], `${id} 再打开没有从头来`);
        await lab.key('Escape');
        await until(`${id} 又关了`, async () => await panel() === null);
      }
      steady = await steadyPress();
      await lab.click(`css:${ANCHORS.primary.css}`); // 停下，不等它写完
    } finally {
      server.close();
      await lab.cli('quota-url', 'off');
    }
    await calm();
    // 点我们的东西，正在打的字和选区都不动
    await lab.type('草稿');
    for (const type of ['keyDown', 'keyUp']) await lab.page.send('Input.dispatchKeyEvent', { type, key: 'ArrowLeft', code: 'ArrowLeft', windowsVirtualKeyCode: 37, modifiers: 8 });
    const scene = `JSON.stringify([document.querySelector('[data-composer-field] [contenteditable=true]').innerText, String(getSelection()), Boolean(document.activeElement.closest('[data-composer-field]'))])`;
    const before = await lab.eval(scene);
    await press('buddies', 'button');
    assert.equal(await lab.eval(scene), before);
    await lab.key('Backspace');
    return `Esc 不停生成；再打开都从头来；${steady}；键盘走过 ${path_.join(' → ')}`;
  };
  for (const skin of WEAR) await step('面板', () => tryPanels(skin), skin === 'paper' ? '' : ` ${skin}`);
  if (arg('skin')) await lab.cli('skin', 'paper');

  await step('换模型和强度', async () => {
    const say = async (text = '直接写，1 秒') => { await calm(); await lab.say(text); await moment('write'); };
    const ours = () => inside('gauges', `(r) => ['.model', '.effort'].map((css) => r.querySelector(css)).map((n) => (n?.getClientRects().length ? n.textContent.replace(/^推理/, '').trim() : '')).filter(Boolean).join(' ')`);
    // 1.4.324 中文界面的按钮也会用英文短名。只转换已知的强度后缀，模型名和档位仍要逐一相符。
    const translated = new Map([['Low', '低'], ['Med', '中'], ['Medium', '中'], ['High', '高'], ['Max', '最大']]);
    const same = (name, level) => until(`读数条和 Orca 的按钮都是 ${name}，${level ? '写着' : '不写'}强度`, async () => {
      const [mine, theirs] = [await ours(), (await orcaModel()).split(', ')[0]];
      const suffix = theirs.slice(name.length + 1);
      const expected = level ? `${name} ${translated.get(suffix) ?? suffix}` : name;
      if ((level ? theirs.startsWith(name + ' ') && suffix : theirs === name) && mine === expected) return mine;
      throw new Error(`读数条“${mine}”，Orca“${theirs}”`);
    });
    const levels = async () => { const { efforts, effortsKnown } = (await chat()).options; return [efforts.length, effortsKnown]; };
    const raw = () => lab.eval(`window.api.runtime.call({ method: 'agentSession.options', params: { sessionId: document.querySelector('[data-native-chat-composer-scope]').getAttribute('data-native-chat-composer-scope').split(':').pop() } }).then((r) => { const x = r.result ?? r; const m = x.models?.find((m) => m.id === x.current?.model); return JSON.stringify([x.current?.model, x.current?.effort, m?.efforts?.length, m?.effortsKnown]); })`);
    const learned = (count) => until(`知道有 ${count} 档了`, async () => String(await levels()) === `${count},true`).catch(async (error) => { throw new Error(`${error.message}；页面记着 ${await levels()}，这会儿再问 Orca 是 ${await raw()}`); });
    /** 在 Orca 自己的菜单里换，我们也要跟上。 */
    const inOrca = async (name, level) => {
      await lab.eval(`document.querySelector('[data-composer-control="model"] button').click()`);
      await until(`Orca 的菜单里点 ${name}`, () => lab.eval(`(() => { const n = [...document.querySelectorAll('[cmdk-item],[role=option]')].find((x) => x.innerText.includes('${name}')); n?.click(); return Boolean(n); })()`));
      const menu = () => lab.eval(`Boolean(document.querySelector('[data-composer-control="model"] [aria-expanded=true]'))`);
      try {
        return level === undefined ? await until(`Orca 换到 ${name}`, async () => (await orcaModel()).startsWith(name) && name) : await same(name, level);
      } finally {
        // 即使比较失败，也不要把菜单留在下一项测试的输入框上。
        if (await menu()) await lab.key('Escape');
        await until('Orca 的菜单关了', async () => !(await menu()));
      }
    };
    const closed = () => until('面板关了，焦点回输入框', async () => await panel() === null && await focused() === '输入框');

    // 前面的步骤按停过，Orca 换了进程就说不出现在是哪档强度。先说一句，让它重新报上来。
    await say();
    await calm();
    const wanted = await until('模型表', async () => { const now = (await chat()).options; return now?.models.length >= 5 && now; });

    // 它还在写的时候，在 Orca 的菜单里换到一个没去过的模型：Orca 先记着，下一句才真换。这之前说得出是哪档，说不出有几档。
    await say('直接写，4 秒');
    const first = await inOrca('Gemini 4 Neon', true);
    await moment('done');
    await same('Gemini 4 Neon', true);
    assert.deepEqual(await levels(), [0, false], 'Orca 已经知道它有几档，这一段等于没试');
    await shot('强度-不知道有几档');
    await press('gauges', '.effort');
    await until('面板里说怎么才知道', async () => await panel() === 'effort' && (await inside('effort', `(r) => r.querySelector('[role=dialog]').innerText`)).includes('再说一句话，就知道有几档了'));
    assert.equal(await inside('effort', `(r) => r.querySelectorAll('[data-pick]').length`), 0);
    await shot('强度-不知道有几档-面板');
    await lab.key('Escape');
    await closed();
    await say();
    await calm();
    await learned(2);
    const told = await same('Gemini 4 Neon', true);
    await shot('强度-说过一句');

    // 按停以后：Orca 说不出是哪档，两边都不写；再说一句就都回来。要赶在亲手选强度之前试，选过的它一直记得。
    const before = await inOrca('Fake Pro', true);
    await say('直接写，20 秒');
    await lab.click(`css:${ANCHORS.primary.css}`);
    await calm();
    await same('Fake Pro', false);
    assert.equal(await inside('gauges', `(r) => Boolean(r.querySelector('.effort'))`), true, '有几档是知道的，按钮要留着，点开还能选');
    await inOrca('GPT-6 mini', false);
    await say();
    await calm();
    await learned(2);
    const after = await same('GPT-6 mini', true);

    // 在我们的面板里换模型、选强度。
    await wait(2000); // 刚写完不到一秒就换，Orca 也是先记着；等它歇下来，当场就换
    await press('gauges', '.model');
    await lab.page.send('Input.insertText', { text: 'opus' });
    await until('搜到了', async () => await aim('models') === 'claude-opus-5-6');
    await lab.key('Enter');
    await same('Opus 5.6', true);
    await closed();
    await learned(5);
    await press('gauges', '.effort');
    const from = await aim('effort');
    await lab.key('ArrowUp');
    await wait(60);
    const to = await aim('effort');
    assert.notEqual(to, from);
    await lab.key('Enter');
    await until('强度真的改了', async () => (await chat()).options.effort === to);
    const shown = (await same('Opus 5.6', true)).split(' ').at(-1);

    // 真没有强度的不写。Orca 的按钮上还写着刚才亲手选的那档，不起作用，这一处我们不跟。
    await inOrca('Fake Flash');
    await until('我们跟着变，不写强度', async () => await ours() === 'Fake Flash' && String(await levels()) === '0,true');
    assert.equal(await inside('gauges', `(r) => Boolean(r.querySelector('.effort'))`), false, 'Fake Flash 没有强度，不该写');
    return `${wanted.models.length} 个模型；它在写时换到没去过的模型，还不知道有几档，写“${first}”，说过一句知道有 2 档，写“${told}”；“${before}”按停以后两边都不写，换了模型再说一句回到“${after}”；${from} → ${to}（写作“${shown}”）。模型和强度都与 Orca 一致`;
  });

  await step('伙伴', async () => {
    await calm();
    const tree = () => lab.eval(`document.querySelector('[data-tab-group-strip-id]')?.dataset.worktreeId`);
    const home = await tree();
    const here = (await chat()).chat.id;
    await lab.say('说几句，9 秒');
    await moment('think', 25_000);
    // 去另一个工作区开一个对话，正在干活的那只应该在那边露面；点它跳回来。
    try {
      await lab.visit('second');
      await until('切到第二个工作区', async () => (await chat())?.chat.id !== here);
      await lab.newChat();
      const there = await until('第二个对话', async () => { const id = (await chat())?.chat.id; return id && id !== here && id; });
      const list = await until('另一只露面', async () => { const all = JSON.parse(await inside('buddies', `(r) => JSON.stringify([...r.querySelectorAll('button')].map((n) => [n.dataset.id, n.dataset.state]))`)); return all.length === 2 && all; }, { timeoutMs: 12_000 });
      assert.deepEqual([list[0], list[1][0]], [[there, 'idle'], here]);
      await shot('伙伴');
      await press('buddies', `[data-id="${here}"]`);
      await until('跳回第一个工作区的对话', async () => (await chat())?.chat.id === here, { timeoutMs: 8000 });
    } finally { if (await tree() !== home) await lab.visit(home); } // 没跳回来也要回去，不然后面的步骤没有对话可用，跟着全倒
    await until('做完就走，自己那只留下', async () => await inside('buddies', `(r) => r.querySelectorAll('button').length`) === 1, { timeoutMs: 40_000 });
    return '跨工作区点一下就到';
  });

  if (!server) console.log('– 远端对话  没给 --server，没跑');
  else await step('远端对话', async () => {
    const RTT = 280; // 模拟跨地区连接的往返延迟
    const most = {
      '新开一个对话：接上数据流': 4000, '发出去：显示在想': 500, 'Orca 停下以后：显示做完': 500, '批准卡片出来：显示等你': 300,
      '选模型：换好': 1200, '选强度：换好': 600, '换皮肤（命令前后一共）': 2500, '别的对话开工：伙伴露面': 10_000, '点伙伴：跳过去': 1500,
      '切回看过的：模型、强度空多久': 0, '切回看过的：上下文空多久': 0, '切回看过的：接上数据流': 50, '切回正在写的：显示在写': 300,
      '第一次打开：模型、强度': 500, '第一次打开：上下文': 500, '第一次打开正在写的：显示在写': RTT * 6 + 700,
      '断线：说清读数是断线前的': 1000, '网好了以后：又显示在写': RTT * 5 + 900,
    };
    const tree = () => lab.eval(`document.querySelector('[data-tab-group-strip-id]')?.dataset.worktreeId`);
    const home = await tree();
    const far = new RemoteHost({ lab, server, rtt: RTT });
    try {
      await far.start();
      await far.pair();
      const { table, notes } = await walk({
        lab, far, shot, skins: shots ? ['yuanshan', 'ziwu', 'qiming'] : ['ziwu', 'qiming'],
        install: () => reinstall(BENCH, async () => (await stats()).skin),
      });
      const text = Object.entries(table).map(([name, ms]) => `${name} ${ms ?? '没等到'}`).join('，');
      most['网好了以后：又显示在写'] += notes.hostBack; // 主机连回来是 Orca 自己的事，它退避着重试
      assert.deepEqual(notes.moments.filter((name) => name !== 'idle'), ['think', 'write', 'done'], JSON.stringify(notes));
      assert.match(notes.offline, /断线前/, JSON.stringify(notes));
      assert.deepEqual(Object.keys(most).filter((name) => table[name] == null || table[name] > most[name]), [], text);
      const { code, out } = await lab.cli('check');
      assert.equal(code, 0, out);
      assert.match(out, /✓ 会话流真的在来数据（远端主机，[\d.]+ (毫)?秒接上）/);
      return `来回 ${RTT} 毫秒；${text}（毫秒）`;
    } finally {
      far.relay?.mend();
      if (await tree() !== home) await lab.visit(home);
      await until('回到本机', async () => await tree() === home);
      if (far.id) await lab.eval(`window.api.runtimeEnvironments.remove({ selector: ${JSON.stringify(far.id)} })`);
      await far.close();
      await lab.cli('skin', 'paper');
    }
  });

  await step('窗口大小', async () => {
    await calm();
    const notes = [];
    try { for (const width of [1000, 1280, 1920]) for (const scale of [1, 1.25, 1.5]) {
      await lab.resize(width, Math.round(width * 0.64), scale);
      const wrong = await lab.overlaps();
      for (const [part, button] of [['gauges', '.model'], ['settings', '.entry']]) {
        if (part === 'gauges' && !await mounted('gauges')) continue;
        await press(part, button);
        wrong.push(...await lab.overlaps());
        if (scale === 1) await shot(`窗口-${width}-${part}`);
        await lab.key('Escape');
        await wait(80);
      }
      assert.deepEqual([...new Set(wrong)], [], `${width}@${scale}`);
      notes.push(`${width}@${scale * 100}% ${await mounted('gauges') ? await inside('gauges', `(r) => r.querySelectorAll('button:not([hidden])').length`) : 0} 项`);
    } } finally { await lab.resize(0); }
    return notes.join('，');
  });

  await step('入口', async () => {
    await calm();
    const LONG = '把顶栏入口的位置改稳，别跟着标题长短来回跳';
    const tree = () => lab.eval(`document.querySelector('[data-tab-group-strip-id]')?.dataset.worktreeId`);
    const home = await tree();
    /** 这个工作区里每个对话都改成这个名字。不用点标签，开着的面板不会关。刚开的会话要等它起来才改得了。 */
    const rename = (name) => until(`标题都改成 ${name}`, () => lab.eval(`(async () => {
      const all = [...document.querySelectorAll('[data-tab-id^="structured-agent-session-"]')];
      const left = all.filter((n) => n.dataset.tabTitle !== ${JSON.stringify(name)});
      await Promise.all(left.map((n) => window.api.runtime.call({ method: 'agentSession.rename', params: { sessionId: n.dataset.tabId.replace('structured-agent-session-', ''), name: ${JSON.stringify(name)} } })));
      return all.length > 0 && !left.length;
    })()`), { timeoutMs: 15_000 });
    const where = async () => {
      const { entry } = await stats();
      const end = await lab.eval(`Math.max(...[...document.querySelectorAll('[data-tab-strip-scroller]')].map((n) => n.getBoundingClientRect().right))`);
      return (entry.edge === 'bottom' ? '状态栏' : entry.left >= end ? '右上' : '别处') + (entry.width === 96 ? '宽' : '窄');
    };
    const get = (spot, timeoutMs = 6000) => until(`入口到${spot}`, async () => { const now = await where(); return now === spot || Promise.reject(new Error(now)); }, { timeoutMs });
    const stay = async (spot, ms) => { const end = Date.now() + ms; while (Date.now() < end) { assert.equal(await where(), spot); await wait(80); } };
    const drawer = () => lab.click('css:button[aria-label="切换右侧边栏"]');
    /** 打开设置面板看一眼：不盖左边栏、不压 Orca 的按钮。 */
    const peek = async (name) => {
      await press('settings', '.entry');
      assert.equal(await panel(), 'settings');
      await wait(300);
      const side = await lab.eval(`document.querySelector('[data-app-left-column]').getBoundingClientRect().right`);
      const left = await inside('settings', `(r) => r.querySelector('[role=dialog]').getBoundingClientRect().left`);
      await shot(`入口-${name}`);
      assert.ok(left >= side, `${name}：设置面板盖住了左边栏（${left} < ${side}）`);
      assert.deepEqual(await lab.overlaps(), [], name);
      await lab.key('Escape');
      await until('面板关了', async () => await panel() === null);
    };
    /**
     * 把一块能滚的从一头滚到另一头，入口一动不动。
     * 里面的按钮滚出去就看不见了，坐标却还落在顶栏里：真有这样的，这一趟才算数。
     */
    const roll = async (name, finder) => {
      const { ghosts, spots } = JSON.parse(await lab.eval(`(async () => {
        const box = ${finder};
        const entry = () => { const b = [...document.querySelectorAll('[${DOM_ATTR}="settings"]')].find((n) => n.shadowRoot).shadowRoot.querySelector('.entry').getBoundingClientRect(); return [b.left, b.top, b.width].map(Math.round).join(); };
        const strips = Math.max(...[...document.querySelectorAll('[data-tab-strip-scroller]')].map((n) => n.getBoundingClientRect().right));
        const spots = new Set([entry()]);
        const ghosts = new Set();
        const far = box.scrollHeight - box.clientHeight;
        for (let i = 0; i <= 60; i += 1) {
          box.scrollTop = far * (1 - Math.abs(i - 30) / 30);
          window.dispatchEvent(new Event('resize')); // 光是滚，内核不会重看；这里要它每一步都量
          await new Promise((done) => requestAnimationFrame(() => setTimeout(done, 30)));
          spots.add(entry());
          for (const n of box.querySelectorAll('button, input, a[href], img')) {
            const b = n.getBoundingClientRect();
            if (b.width > 1 && b.height > 1 && b.top < 35 && b.bottom > 0 && b.right > strips) ghosts.add(n);
          }
        }
        return JSON.stringify({ ghosts: ghosts.size, spots: [...spots] });
      })()`));
      assert.ok(ghosts > 0, `${name}：没有按钮滚到顶栏那么高，这一趟等于没试`);
      assert.equal(spots.length, 1, `${name}滚起来，入口跟着跳：${spots.join(' → ')}`);
      return ghosts;
    };
    const notes = [];
    // CDP 点击绕过系统的拖动区。直接查样式算出来的值，防止皮肤用 all: unset 清掉 no-drag。
    const wrong = [];
    const checkDrag = async (fromBottom) => {
      const checked = [];
      for (const skin of ['qiming', 'ziwu', 'yuanshan', 'paper']) { // paper 没画入口，用自带画法
        const { code, out } = await lab.cli('skin', skin);
        assert.equal(code, 0, out);
        await wearing(skin);
        await still();
        await get(fromBottom ? '状态栏宽' : '右上宽');
        assert.equal((await stats()).parts.find((part) => part.id === 'settings').plain, skin === 'paper', skin);
        if (fromBottom) {
          // 从状态栏向上打开，面板的上沿也可能落在拖动区里。
          await press('settings', '.entry');
          assert.equal(await panel(), 'settings');
          await wait(300);
        }
        const controls = await lab.eval(`(() => {
          const bar = navigator.windowControlsOverlay;
          const height = bar?.visible ? bar.getTitlebarAreaRect().height : 36;
          const found = [];
          for (const host of document.querySelectorAll('[${DOM_ATTR}]')) {
            if (!host.shadowRoot) continue;
            const part = host.getAttribute('${DOM_ATTR}');
            for (const n of host.shadowRoot.querySelectorAll('button, input, a[href], [role=button], [data-pick], [role=dialog]')) {
              const b = n.getBoundingClientRect();
              if (!b.width || !b.height || b.bottom <= 0 || b.top >= height || b.right <= 0 || b.left >= innerWidth) continue;
              const style = getComputedStyle(n);
              if (style.visibility !== 'visible' || style.pointerEvents === 'none' || n.matches(':disabled')) continue;
              const name = n.matches('.entry') ? '入口' : n.matches('[role=dialog]') ? '面板' : n.localName;
              found.push({ part, name, region: style.getPropertyValue('-webkit-app-region') });
            }
          }
          return found;
        })()`);
        if (!fromBottom) assert.ok(controls.some((n) => n.part === 'settings' && n.name === '入口'), skin + '：顶栏里没查到入口');
        for (const n of controls) if (n.region !== 'no-drag') wrong.push(`${skin} ${n.part} ${n.name}：${n.region}`);
        checked.push(`${skin} ${controls.map((n) => n.name).join('、') || '无重叠'}`);
        if (fromBottom) {
          await lab.key('Escape');
          await until('面板关了', async () => await panel() === null);
        }
      }
      notes.push((fromBottom ? '从状态栏打开时' : '顶栏') + checked.join('，'));
    };
    try {
      const files = path.join(lab.dir, 'home', 'entry');
      fs.mkdirSync(files, { recursive: true });
      for (let i = 10; i < 70; i += 1) fs.writeFileSync(path.join(files, `文件-${i}.md`), '');
      await lab.visit('entry');
      await until('新工作区的顶栏', async () => ![home, undefined].includes(await tree()));
      if (await lab.eval(`Boolean(document.querySelector('[data-right-sidebar-open]'))`)) await drawer();
      const tabs = () => lab.eval(`document.querySelectorAll('[data-tab-id]').length`);
      const upTo = async (count) => { for (let had = await tabs(); had < count; had = await tabs()) { await lab.newChat(); await until('多一个标签', async () => await tabs() > had, { timeoutMs: 15_000 }); } };
      await checkDrag(false);
      await lab.resize(1000, 700);
      await upTo(3);
      // 从这里起每一帧画完都查：入口有没有压着 Orca 的东西。
      await lab.eval(`(() => {
        const watch = window.__entry = { frames: 0, bad: [], on: true };
        const look = () => {
          const box = [...document.querySelectorAll('[${DOM_ATTR}="settings"]')].find((n) => n.shadowRoot)?.shadowRoot.querySelector('.entry')?.getBoundingClientRect();
          if (!box?.width) return;
          watch.frames += 1;
          for (const n of document.querySelectorAll('button, input, a[href], [data-tab-id]')) {
            const b = n.getBoundingClientRect();
            if (!b.width || b.bottom <= box.top || b.top >= box.bottom) continue;
            if (n.closest('[data-radix-popper-content-wrapper]')) continue; // 弹出来的菜单盖在入口上面，不算
            const page = n.closest('[data-native-chat-scroll], [data-slot=scroll-area-viewport]')?.getBoundingClientRect();
            if (page && Math.min(b.bottom, page.bottom, box.bottom) <= Math.max(b.top, page.top, box.top)) continue; // 在对话、文件列表里滚出去了，看不见
            const s = n.closest('[data-tab-strip-scroller]')?.getBoundingClientRect();
            const [left, right] = [Math.max(b.left, s?.left ?? 0), Math.min(b.right, s?.right ?? innerWidth)];
            if (right > left && Math.min(right, box.right) - Math.max(left, box.left) > 0.5) watch.bad.push((n.getAttribute('aria-label') ?? n.dataset.tabTitle) + ' ' + [left, right, box.left, box.right].map(Math.round));
          }
        };
        const loop = () => requestAnimationFrame(() => { const after = new MessageChannel(); after.port1.onmessage = look; after.port2.postMessage(0); if (watch.on) loop(); });
        loop();
      })()`);
      for (const [width, height, count] of [[1000, 700, 3], [1280, 820, 5]]) {
        await lab.resize(width, height);
        await upTo(count);
        await rename('短');
        await get('右上宽');
        await peek(`${width}-短标题`);
        await rename(LONG);
        await get('右上窄', 1500);
        await peek(`${width}-长标题`);
        await rename('短');
        const from = Date.now();
        await stay('右上窄', 2500);
        await get('右上宽');
        notes.push(`${width}：变长马上变窄，变短 ${((Date.now() - from) / 1000).toFixed(1)} 秒后变宽`);
      }
      // 面板开着时标题变短，也不变宽；关上以后再等几秒。
      await rename(LONG);
      await get('右上窄', 1500);
      await press('settings', '.entry');
      await rename('短');
      await stay('右上窄', 4500);
      assert.equal(await panel(), 'settings');
      await lab.key('Escape');
      await stay('右上窄', 2500);
      await get('右上宽');
      // 滚起来：先是长对话，再是右边栏的文件列表。
      const TALK = `[...document.querySelectorAll('[data-native-chat-scroll]')].find((n) => n.clientHeight)`;
      for (let i = 0; i < 4; i += 1) { await lab.say('直接写 1 秒'); await moment('write', 25_000); await moment('done', 25_000); }
      const talked = await roll('对话', TALK);
      await drawer();
      const LIST = `[...document.querySelectorAll('[data-right-sidebar-open] [data-slot=scroll-area-viewport]')].find((n) => n.clientHeight && n.scrollHeight > n.clientHeight + 200)`;
      await until('右边栏里的文件列表', () => lab.eval(`Boolean(${LIST})`));
      await wait(3500); // 右边栏一开顶上的空位就变了，等入口自己站稳
      const listed = await roll('右边栏的列表', LIST);
      await drawer();
      await get('右上宽');
      notes.push(`对话里 ${talked} 个、文件列表里 ${listed} 个按钮滚到顶栏那么高，入口没动`);
      // 标签开满：Orca 自己在“+”和“⋯”中间留了一条，够放图标。再左右分屏，这条也没了，才去状态栏。
      await lab.resize(1000, 700);
      await until('标签多得要滚', () => lab.eval(`Boolean(document.querySelector('button[aria-label="向右滚动标签页"]'))`));
      await get('右上窄', 1500);
      await peek('1000-标签开满');
      await Promise.all([stay('右上窄', 2500), upTo(6)]); // 开着“+”的菜单、多一个标签，都不用动
      const [x, y] = await lab.eval(`(() => { const s = document.querySelector('[data-tab-strip-scroller]').getBoundingClientRect(); const r = [...document.querySelectorAll('[data-tab-id^="structured"]')].map((n) => n.getBoundingClientRect()).find((b) => b.left >= s.left && b.right <= s.right); return [r.left + 30, r.top + 13]; })()`);
      const mouse = (type, to) => lab.page.send('Input.dispatchMouseEvent', { type, x: to[0], y: to[1], button: 'left', buttons: 1, clickCount: 1 });
      await mouse('mousePressed', [x, y]);
      for (let i = 1; i <= 12; i += 1) { await mouse('mouseMoved', [x + (920 - x) * i / 12, y + (350 - y) * i / 12]); await wait(40); }
      await wait(300);
      await mouse('mouseReleased', [920, 350]);
      await until('左右分屏', () => lab.eval(`document.querySelectorAll('[data-tab-group-strip-id]').length === 2`));
      await rename(LONG);
      await get('状态栏宽', 1500);
      await peek('1000-分屏放不下');
      await drawer(); // 右边栏一开，它顶上就空出一段
      await until('右边栏开了', () => lab.eval(`Boolean(document.querySelector('[data-right-sidebar-open]'))`));
      await stay('状态栏宽', 2300);
      await get('右上宽');
      await peek('1000-搬回右上角');
      await drawer();
      await get('状态栏宽', 1500);
      const { frames, bad } = JSON.parse(await lab.eval('window.__entry.on = false, JSON.stringify(window.__entry)'));
      assert.deepEqual([...new Set(bad)], [], `${frames} 帧里有 ${bad.length} 处压着 Orca 的东西`);
      notes.push('标签开满留图标，分屏也放不下才去状态栏，空出来几秒后搬回', `${frames} 帧没有一帧压着 Orca 的按钮`);
      await lab.resize(1000, 500);
      await checkDrag(true);
      assert.deepEqual(wrong, [], '顶栏里能点的都得是 no-drag：' + wrong.join('，'));
      notes.push('顶栏里能点的都是 no-drag');
    } finally {
      await lab.resize(0);
      await lab.visit(home);
    }
    await until('回到原来的工作区', async () => await tree() === home);
    return notes.join('；');
  });

  await step('逐个弄坏', async () => {
    for (const id of PARTS) {
      const { code, out } = await lab.cli('skin', `broken-${id}`);
      assert.equal(code, 0, out);
      const { parts } = await stats();
      const gone = parts.filter((part) => PARTS.includes(part.id) && !part.mounted).map((part) => part.id);
      // 设置入口坏了要退回自带的画法，不能不见。
      assert.deepEqual(gone, id === 'settings' ? [] : [id]);
      assert.equal(parts.find((part) => part.id === id).brokenHere, true);
    }
    assert.ok((await stats()).parts.find((part) => part.id === 'settings'));
    assert.equal((await lab.cli('skin', 'plain')).code, 0);
    await until('换一套又都回来', async () => (await stats()).parts.filter((part) => PARTS.includes(part.id)).every((part) => part.mounted === 1));
    return `${PARTS.length} 个部件挨个坏一遍，每次只有它自己不见；设置入口退回自带的画法`;
  });

  await step('坏皮肤', async () => {
    const notes = [];
    for (const [id, reason] of [['no-seeds', /种子不全/], ['bad-js', /没跑起来：SyntaxError/], ['bad-asset', /broken\.png 打不开/], ['all-bad', /画不出来/]]) {
      const { code, out } = await lab.cli('skin', id);
      assert.equal(code, 1, out);
      assert.match(out, reason);
      const now = await stats();
      assert.equal(now.skin, null);
      assert.deepEqual(now.parts.filter((part) => part.mounted).map((part) => part.id), ['settings', 'chooser'], `${id}：应该只剩设置的入口`);
      assert.ok(now.parts.find((part) => part.id === 'settings').plain, '设置入口该用自带的画法');
      assert.equal(now.state.skins.current, id);
      assert.match(now.state.skins.error, reason);
      assert.equal(await lab.eval(`document.querySelector('[data-native-chat-root]').hasAttribute('${DOM_ATTR}-hide')`), false);
      // 设置面板上写人话，不是后台那句原文。
      await press('settings', '.entry');
      const told = await until(`设置面板里说 ${id} 用不了`, async () => { const list = await inside('settings', `(r) => [...r.querySelectorAll('.box .note')].map((n) => n.textContent)`); return list.length && list; });
      const { name } = now.state.skins.list.find((item) => item.id === id);
      assert.ok(told.includes(`${name.zh}：这套现在用不了`), `面板上写的是：${told.join(' / ')}`);
      assert.ok(told.every((text) => text.endsWith('：这套现在用不了')), `有一句不是人话：${told.join(' / ')}`);
      if (id === 'bad-js') await shot('坏皮肤');
      await lab.key('Escape');
      await until('设置关了', async () => await panel() === null);
      // 从入口点回一套好的。
      await lab.eval(`document.querySelector('[${DOM_ATTR}="chooser"]').shadowRoot.querySelector('[data-id="paper"]').click()`);
      await until('换回纸', async () => { const s = await stats(); return s.skin === 'paper' && !s.state.skins.error && s.parts.find((part) => part.id === 'line').mounted === 1; });
      notes.push(id);
    }
    assert.match((await lab.cli('skin', 'not-there')).out, /没有叫/);
    return `${notes.length} 种坏法都退回原样，命令行写明原因，设置里说人话，还能换回好的`;
  });

  await step('铺满窗口', async () => {
    const seen = async () => JSON.parse(await lab.eval(`JSON.stringify((() => {
      const box = (node) => { const b = node.getBoundingClientRect(); return [b.x, b.y, b.width, b.height].map(Math.round); };
      const back = (css) => getComputedStyle(document.querySelector(css)).backgroundColor;
      return { sea: [...document.querySelectorAll('[${DOM_ATTR}="line"]')].map(box), window: [0, 0, innerWidth, innerHeight], backs: ['[data-shell-card]', '#workspace-list-region', '[data-native-chat-root]', '[data-orca-status-bar]'].map(back) };
    })())`));
    assert.equal((await lab.cli('skin', 'paper')).code, 0);
    await wait(300);
    const before = await seen();
    assert.ok(before.backs.every((color) => color !== 'rgba(0, 0, 0, 0)'));
    assert.equal((await lab.cli('skin', 'ink')).code, 0);
    await wait(300);
    const now = await seen();
    assert.deepEqual(now.sea, [now.window], '海要正好铺满整个窗口，而且只有一片');
    assert.ok(now.backs.every((color) => color === 'rgba(0, 0, 0, 0)'), `还有底色挡着：${now.backs}`);
    await shot('铺满窗口');
    // 侧栏里吸顶的分组名：没滚动时后面什么都没有，真吸住了才糊，滚回去就撤。把侧栏压矮才滚得起来。
    const group = '[data-app-left-column] [data-worktree-sticky-header][class~="sticky"]';
    const haze = () => lab.eval(`(() => { const n = document.querySelector('${group}'); return [getComputedStyle(n), getComputedStyle(n, '::before')].map((s) => s.backdropFilter).join(' '); })()`);
    const scroll = async (top) => { await lab.eval(`window.__side.scrollTop = ${top}`); await wait(300); };
    assert.equal(await haze(), 'none none', '没滚动时分组名后面就有东西');
    await lab.eval(`(() => { let n = document.querySelector('${group}').parentElement; while (!/auto|scroll/.test(getComputedStyle(n).overflowY)) n = n.parentElement; window.__side = n; window.__sideStyle = n.getAttribute('style'); n.style.height = n.style.maxHeight = '70px'; })()`);
    await scroll(20);
    assert.match(await haze(), /^none blur/, '吸住了却没糊，底下的行会透上来');
    await shot('铺满窗口-分组名吸住');
    await scroll(0);
    assert.equal(await haze(), 'none none', '滚回去没撤掉');
    await scroll(20);
    assert.equal((await lab.cli('skin', 'paper')).code, 0);
    await wait(300);
    assert.equal(await haze(), 'none none', '吸住时换走皮肤，糊的那层还留着');
    await lab.eval(`(() => { window.__side.scrollTop = 0; if (window.__sideStyle === null) window.__side.removeAttribute('style'); else window.__side.setAttribute('style', window.__sideStyle); })()`);
    assert.equal((await lab.cli('skin', 'ink')).code, 0);
    await wait(300);
    // 侧栏开着、收起，页面上哪个大块都不许还有看得见的边框或影子。对话里面的不算：长消息自带一层平时看不见的选中圈。
    const lines = () => lab.eval(`[...document.querySelectorAll('body *')].filter((n) => { const b = n.getBoundingClientRect(); return b.width > 500 && b.height > 400 && !n.closest('[${DOM_ATTR}]') && !n.parentElement.closest('[data-native-chat-root]') && getComputedStyle(n).visibility !== 'hidden'; }).flatMap((n) => [null, '::before', '::after'].map((part) => {
      const s = getComputedStyle(n, part);
      if (part && ['none', 'normal'].includes(s.content)) return '';
      const edges = ['Top', 'Right', 'Bottom', 'Left'].filter((side) => parseFloat(s['border' + side + 'Width']) && s['border' + side + 'Color'] !== 'rgba(0, 0, 0, 0)');
      return edges.length || s.boxShadow !== 'none' ? [n.tagName, String(n.className).slice(0, 40), part, edges, s.boxShadow].join(' ') : '';
    })).filter(Boolean)`);
    assert.deepEqual(await lines(), [], '侧栏开着时还有细线');
    // 侧栏收起、图标栏自动收起再滑出来，都不能漏出底色或影子。
    const clear = (css, pseudo = null) => lab.eval(`(() => { const s = getComputedStyle(document.querySelector('${css}'), ${JSON.stringify(pseudo)}); return [s.backgroundColor, s.boxShadow, s.borderColor].join(' | '); })()`);
    const setting = (patch) => lab.eval(`(async () => { for (const node of [...document.querySelectorAll('script[type=module][src], link[rel=modulepreload][href]')].slice(0, 40)) { const store = Object.values(await import(node.src || node.href)).find((x) => typeof x?.getState === 'function' && x.getState()?.updateSettingsOrThrow); if (store) return store.getState().updateSettingsOrThrow(${JSON.stringify(patch)}); } })()`);
    await lab.dismissTour();
    await lab.click('css:button[aria-label="切换侧边栏"]');
    await wait(600);
    assert.equal(await lab.eval(`document.querySelector('[data-app-left-column] [data-worktree-sticky-header], [role=option][data-worktree-id]')?.getClientRects().length ?? 0`), 0, '侧栏没收起来，下面几条就没测到');
    assert.match(await clear('[data-workspace-shell-content]', '::before'), /^rgba\(0, 0, 0, 0\) \| none/, '侧栏收起后，内容区还垫着底色');
    assert.deepEqual(await lines(), [], '侧栏收起后还有细线');
    await shot('铺满窗口-侧栏收起');
    await setting({ appRailAutoHide: true });
    await wait(600);
    assert.match(await clear('nav[class~="group/rail"]'), /\| none \|/, '收起的图标栏影子漏进来了');
    for (const y of [300, 330]) { await lab.point(0, y, 'move'); await wait(150); }
    await until('图标栏滑出来，自己有底色', async () => /translate-x-0/.test(await lab.eval(`document.querySelector('nav[class~="group/rail"]').className`)) && !/^rgba\(0, 0, 0, 0\)/.test(await clear('nav[class~="group/rail"]')));
    await lab.point(700, 300, 'move');
    await setting({ appRailAutoHide: false });
    await lab.click('css:button[aria-label="切换侧边栏"]');
    await wait(600);
    assert.equal((await lab.cli('skin', 'paper')).code, 0);
    await wait(300);
    assert.deepEqual((await seen()).backs, before.backs, '换走以后底色要还回来');
    return '从侧栏、顶栏、状态栏底下穿过去；换走就还原';
  });

  await step('失焦', async () => {
    assert.equal((await lab.cli('skin', 'ink')).code, 0); // 这套的“海”一直在动
    await until('agent 都走了', async () => (await stats()).state.agents.list.length === 0, { timeoutMs: 20_000 });
    const home = await lab.focus();
    const moving = await quiet(1500);
    assert.ok(moving.frames > 20, `盯着看的时候应该在动，只有 ${moving.frames} 帧`);
    await lab.focus(0);
    await until('窗口失焦', () => lab.eval('!document.hasFocus()'));
    await wait(200);
    const { frames, running } = await quiet(QUIET_MS);
    await lab.focus(home);
    await until('焦点回来', () => lab.eval('document.hasFocus()'));
    await until('又动起来', async () => (await quiet(500)).frames > 5);
    assert.equal(frames, 0);
    assert.equal(running, false);
    return `看着时 1.5 秒 ${moving.frames} 帧；失焦 ${QUIET_MS / 1000} 秒 0 帧；回来后又动`;
  });

  await step('空闲', async () => {
    assert.equal((await lab.cli('skin', 'paper')).code, 0);
    await until('都安静了', async () => { const s = await stats(); return s.state.agents.list.length === 0 && s.chats[0].moment.name !== 'done'; }, { timeoutMs: 20_000 });
    await wait(1000);
    const { frames, running } = await quiet(QUIET_MS);
    assert.equal(frames, 0);
    assert.equal(running, false);
    return `${QUIET_MS / 1000} 秒 ${frames} 帧`;
  });

  await step('隔离', async () => {
    await reinstall(STRESS, () => lab.eval('Boolean(window.__steady)'));
    await lab.eval(`window.dispatchEvent(new Event('stress-poke'))`);
    const drawn = ['bad-mount', 'bad-update', 'bad-frame', 'bad-listener', 'bad-promise'];
    await until('坏部件都撤掉', async () => { const { parts } = await stats(); return drawn.every((id) => parts.find((part) => part.id === id).brokenHere) && parts.every((part) => !part.id.startsWith('bad-') || part.id === 'bad-unmount' || !part.mounted); });
    const { parts } = await stats();
    for (const id of ['steady', 'bad-unmount']) assert.equal(await mounted(id), 1, `${id} 应该还在`);
    assert.ok(parts.find((part) => part.id === 'bad-view').failed);
    assert.equal(parts.some((part) => ['bad-syntax', 'bad-shape'].includes(part.id)), false);
    const updates = await lab.eval('window.__steady.updates');
    await lab.say('坏部件撤掉以后还能用吗，1 秒');
    await moment('write', 20_000);
    await moment('done');
    assert.ok(await lab.eval('window.__steady.updates') > updates, '好部件没有继续更新');
    const log = fs.readFileSync(path.join(lab.config, SLUG, 'daemon.log'), 'utf8');
    for (const id of [...drawn, 'bad-syntax', 'bad-shape', 'bad-view', 'bad-slot', 'bad-draw-syntax']) assert.ok(log.includes(id), `日志里没有 ${id}`);
    await lab.cli('set', 'enabled', 'false');
    await until('总开关关掉后只剩设置入口', async () => (await stats()).parts.every((part) => Boolean(part.mounted) === (part.id === 'settings')));
    assert.ok((await stats()).parts.find((part) => part.id === 'bad-unmount').brokenHere, '收尾出错也要记下');
    await lab.cli('set', 'enabled', 'true');
    await until('打开后好部件回来', async () => await mounted('steady') === 1);
    return `坏掉 ${drawn.length + 6} 个，好的照常，Orca 照常对话`;
  });

  await step('选模型', async () => {
    await reinstall(STRESS, () => lab.eval('window.__steady?.view.models > 1'));
    const choose = (id) => lab.eval(`window.__steady.do.choose('model', '${id}')`);
    assert.deepEqual(await choose('fake-flash'), { ok: true });
    await until('Orca 自己的按钮也变了', () => lab.eval(`document.querySelector('[data-composer-control="model"]').innerText.includes('Fake Flash')`));
    const bad = await choose('no-such-model');
    assert.equal(bad.ok, false);
    await choose('fake-pro');
    return `选中了 Fake Flash；选不存在的被拦下：${bad.reason}`;
  });

  await step('Orca 的颜色', async () => {
    // 会动到用户自己选的主题，所以每一步都拿整份设置比，还要看画面，不只看存进去的值。
    await reinstall(BENCH, probeReady);
    assert.equal((await lab.cli('skin', 'plain')).code, 0);
    const KEYS = ['pluginAppThemeDark', 'pluginAppThemeLight', 'editorThemeDark', 'editorThemeLight', 'terminalThemeDark', 'terminalThemeLight', 'terminalUseSeparateLightTheme', 'terminalColorOverrides', 'terminalColorOverridesLight', 'terminalPluginPalettes'];
    const read = async (names) => JSON.parse(await lab.eval(`window.api.settings.get().then((all) => JSON.stringify(Object.fromEntries(${JSON.stringify(names)}.map((name) => [name, all[name]?.length === 0 ? null : all[name] ?? null]))))`)); // 没有和空列表是一回事
    const face = () => lab.eval(`[document.querySelector('[data-native-chat-root]'), document.querySelector('#workspace-list-region')].map((node) => getComputedStyle(node).backgroundColor).join(' ')`);
    const click = (patch) => lab.eval(`(async () => { // 像用户在 Orca 的设置里点的那样改
      for (const node of [...document.querySelectorAll('script[type=module][src], link[rel=modulepreload][href]')].slice(0, 40)) { const store = Object.values(await import(node.src || node.href)).find((x) => typeof x?.getState === 'function' && x.getState()?.updateSettingsOrThrow); if (store) return store.getState().updateSettingsOrThrow(${JSON.stringify(patch)}); }
    })()`);
    const worn = (base) => until(`Orca 换上${base === 'Dark' ? '深' : '浅'}色那套`, async () => String((await read([`pluginAppTheme${base}`]))[`pluginAppTheme${base}`]).includes('/runtime-'));
    const back = async (why) => {
      const wrong = async () => { const now = await read(KEYS); return KEYS.filter((name) => JSON.stringify(now[name]) !== JSON.stringify(own[name])).map((name) => `${name} 原来 ${JSON.stringify(own[name])} 现在 ${JSON.stringify(now[name])}`); };
      await until('还原', async () => !(await wrong()).length).catch(async () => { throw new Error(`${why}，还差：${(await wrong()).join('；')}`); });
      await until(`${why}：画面也回来`, async () => await face() === look);
    };
    await click({ theme: 'dark', terminalColorOverrides: { cursor: '#ff00ff' } });
    await wait(500);
    const own = await read(KEYS);
    const look = await face();
    const asked = await lab.cli('theme', 'on');
    assert.equal(asked.code, 1, '没人点头就不装');
    assert.match(asked.out, /appearance:write/);
    assert.deepEqual(await read(KEYS), own);
    assert.equal((await lab.cli('theme', 'on', '--yes')).code, 0);
    await lab.cli('skin', 'ink');
    await worn('Dark');
    await until('画面变了', async () => await face() !== look);
    await shot('Orca的颜色-墨');
    await click({ theme: 'light' });
    await worn('Light');
    await click({ theme: 'dark' });
    await wait(400);
    await lab.cli('skin', 'plain');
    await back('换到没配主题的皮肤');
    await lab.cli('skin', 'paper');
    await worn('Dark');
    await lab.cli('set', 'enabled', 'false');
    await back('关总开关');
    await lab.cli('set', 'enabled', 'true');
    await worn('Dark');
    // 后台被强行结束，再直接卸载：这时没有后台帮忙，也要还干净。
    process.kill(Number(/进程号 (\d+)/.exec((await lab.cli('status')).out)[1]), 'SIGKILL');
    await wait(300);
    const { code, out } = await lab.cli('uninstall');
    assert.equal(code, 0, out);
    await back('卸载');
    assert.equal(await lab.eval(`window.api.runtime.call({ method: 'plugins.list', params: {} }).then((reply) => JSON.stringify(reply.result).includes('.${SLUG}'))`), false, '插件要拆掉');
    return '深浅各一套；换皮肤、关总开关、强杀后卸载，设置和画面都还得一样';
  });

  await step('刷新窗口', async () => {
    await reinstall(BENCH, probeReady);
    await lab.cli('skin', 'ink');
    await reload();
    const started = Date.now();
    await until('刷新后重新挂上', async () => (await line()).includes('空闲'), { timeoutMs: 25_000 });
    await until('皮肤和素材也回来', async () => (await stats()).skin === 'ink' && await mounted('line') === 1);
    return `${((Date.now() - started) / 1000).toFixed(1)}s 后回来`;
  });

  await step('给旧版让路', async () => {
    // 冒充旧版：只放上它的两个标记，卸载时它只删后一个。没有数据在变，才试得出后台不推的时候也出得来。
    await calm();
    const up = async () => (await stats()).parts.filter((part) => part.mounted).length;
    const all = await up();
    assert.ok(all >= PARTS.length, `只挂着 ${all} 个`);
    await lab.eval('window.__orcaPrismI18n = {}; window.__orcaPrismTeardown = () => {}');
    await until('旧版在，全都让开', async () => await up() === 0);
    await lab.eval('delete window.__orcaPrismTeardown');
    const started = Date.now();
    await until('旧版卸掉，不刷新也出来', async () => await up() === all);
    const took = ((Date.now() - started) / 1000).toFixed(1);
    await lab.eval('delete window.__orcaPrismI18n');
    return `旧版在时 ${all} 个部件全让开；它卸掉以后 ${took} 秒自己出来，没刷新窗口`;
  });

  await step('重启 Orca', async () => {
    await lab.stopOrca();
    await until('后台知道断了', async () => (await lab.cli('status')).out.includes('在等 Orca'));
    await lab.startOrca();
    await until('重连后挂上', async () => (await line()).includes('空闲'), { timeoutMs: 30_000 });
    const log = fs.readFileSync(path.join(lab.config, SLUG, 'daemon.log'), 'utf8');
    assert.match(log, /连接断了/);
    return '自己连回来了';
  });

  await step('只注入一次', async () => {
    await lab.cli('stop');
    assert.equal(await lab.suite('Boolean(suite)'), false, '停后台后窗口应恢复原样');
    const { code, out } = await lab.cli('once', ...BENCH);
    assert.equal(code, 0, out);
    await until('挂上', async () => (await line()).includes('空闲'));
    assert.equal((await lab.cli('status')).code, 1, '不该留下后台');
    await reload();
    await until('刷新后没了', () => lab.eval(`Boolean(document.querySelector('.native-chat-composer-card')) && !globalThis[Symbol.for('${SLUG}')]`), { timeoutMs: 25_000 });
    return out.trim();
  });

  await step('卸载', async () => {
    // 发送键原来在哪、输入框原来什么样，没装时先量一遍。
    const plainly = () => lab.eval(`(() => {
      const root = document.querySelector('[data-native-chat-root]'); const box = (n) => { const b = n.getBoundingClientRect(); return [b.x, b.y, b.width, b.height].map(Math.round).join(); };
      const card = root.querySelector('.native-chat-composer-card'); const text = card.querySelector('[contenteditable=true]');
      return { key: box(card.querySelector('[class~="group/toolbar"] > :last-child > :last-child button')), card: box(card), contain: getComputedStyle(card).contain, inset: getComputedStyle(text).paddingRight, styles: [document.documentElement, root].map((n) => n.getAttribute('style')?.includes('${SLUG}') ?? false), named: getComputedStyle(document.documentElement).viewTransitionName };
    })()`);
    await lab.cli('stop');
    await until('先还成原样', async () => !(await lab.suite('Boolean(suite)')));
    const before = await plainly();
    await reinstall(BENCH, probeReady);
    // 挑最乱的时候卸：正在漫开，发送键也挪着。
    await lab.cli('skin', 'paper');
    await still();
    await pick('ink');
    await spreading();
    await bentAs('键挪过去了', (now) => now.bent);
    assert.notEqual((await plainly()).key, before.key);
    const { code, out } = await lab.cli('uninstall');
    assert.equal(code, 0, out);
    assert.deepEqual(await plainly(), before, '发送键和输入框要回到没装时的样子');
    const left = JSON.parse(await lab.eval(`JSON.stringify({
      nodes: document.querySelectorAll('[${DOM_ATTR}]').length,
      attrs: [...document.querySelectorAll('*')].filter((n) => n.getAttributeNames().some((a) => a.includes('${SLUG}'))).length,
      sheets: document.adoptedStyleSheets.length,
      handle: Symbol.for('${SLUG}') in window, binding: '${BINDING}' in window,
      globals: Object.getOwnPropertyNames(window).filter((k) => k.toLowerCase().includes('${SLUG}')),
    })`));
    assert.deepEqual(left, { nodes: 0, attrs: 0, sheets: JSON.parse(pageBefore).sheets, handle: false, binding: false, globals: [] });
    assert.deepEqual(fs.readdirSync(lab.config).filter((name) => !filesBefore.includes(name)), [], '自己的目录和新建的开机启动目录都要没了');
    await reload();
    await until('刷新后也没有', () => lab.eval(`Boolean(document.querySelector('.native-chat-composer-card')) && !(Symbol.for('${SLUG}') in window) && !document.querySelector('[${DOM_ATTR}]')`), { timeoutMs: 25_000 });
    await lab.say('卸载以后 Orca 照常吗，1 秒');
    await until('Orca 照常回复', () => lab.eval(`[...document.querySelectorAll('[data-native-chat-message-author="agent"]')].at(-1)?.innerText.includes('第 10 小段')`), { timeoutMs: 25_000 });
    return '窗口、文件、开机启动都没有残留，Orca 照常对话';
  });
} catch (error) {
  console.log(error.message);
  results.push(['中断', false]);
} finally {
  await lab.cli('stop');
  await lab.close();
}
finished = true;
const failed = results.filter(([, ok]) => !ok).length;
console.log(failed ? `\n${failed} 项没过` : `\n${results.length} 项全过`);
process.exitCode = failed ? 1 : 0;

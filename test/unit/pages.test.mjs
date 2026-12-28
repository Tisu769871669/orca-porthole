// 额度面板的分页：哪几份是同一个号、刚过重置时间怎么办、停在哪一页。数字都是编的，形状照真的来。
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createPages } from '../../src/daemon/pages.mjs';
import { createAccounts, createQuotaLedger } from '../../src/daemon/quota.mjs';
import gauges from '../../src/parts/gauges.js';
import quotaPart from '../../src/parts/quota.js';

const NOW = Date.UTC(2026, 11, 26, 15, 0);
const [MIN, HOUR, DAY] = [60_000, 3600_000, 86_400_000];
const FAR = 'b0000000-far';
const zh = (text) => text;
const en = (_zh, text) => text;

const slot = (name, used, resetsAt, minutes, more = {}) => ({ name, group: null, minutes, used, resetsAt, at: NOW - 5 * MIN, exact: true, from: 'measured', ...more });
/** 五小时和每周两个窗口的一份。 */
const plan = (provider, host, { short = 60, week = 30, shift = 0, at = NOW - 5 * MIN, reset = NOW + 3 * DAY } = {}) => ({
  provider, host, balance: null, windows: [slot('session', short, NOW + 2 * HOUR + shift, 300, { at }), slot('weekly', week, reset === null ? null : reset + shift, 10_080, { at })],
});
const purse = (provider, amount, { currency = 'CNY', at = NOW - 5 * MIN, spent, host = 'local' } = {}) => ({ provider, host, windows: [], balance: { list: [{ currency, amount }], at, ...(spent ? { spent } : {}) } });
const antigravity = (host, at) => {
  const pool = (group, week, short, resets) => [
    slot(`${group} · Weekly`, week, resets && NOW + 8 * HOUR, 10_080, { group, at }), slot(`${group} · Five Hour`, short, resets && NOW + 3 * HOUR, 300, { group, at }),
  ];
  return { provider: 'antigravity', host, balance: null, windows: [slot('session', 4, NOW + 3 * HOUR, 300, { at }), slot('weekly', 17, NOW + 8 * HOUR, 10_080, { at }), ...pool('Gemini Models', 17, 4, true), ...pool('Claude and GPT models', 0, 0, null)] };
};
const cursor = { provider: 'cursor', host: 'local', balance: null, windows: ['monthly', 'Cursor Models', 'Other Models'].map((name) => slot(name, 0, NOW + 20 * DAY, 44_640)) };

/** 九份读数，其中三对是同一个号。 */
const nine = () => [
  plan('codex', 'local', { short: 100, week: 38, at: NOW - 6 * MIN }), antigravity('local', NOW - 25 * MIN), cursor,
  plan('claude', FAR, { short: 2, week: 41, reset: NOW + 5 * DAY }), plan('codex', FAR, { short: 100, week: 39, shift: -1000, at: NOW - 3 * MIN }), antigravity(FAR, NOW - 4 * MIN),
  purse('magpie:deepseek', 812.4, { at: NOW - 3 * MIN, spent: { currency: 'USD', amount: 2.5 } }), purse('magpie:hapi', 44, { currency: 'USD', spent: { currency: 'USD', amount: 3 } }), purse('deepseek', 812.9, { at: NOW - 22 * MIN }),
];
const book = (list, clock = { now: NOW }) => { const pages = createPages({ now: () => clock.now }); return { clock, pages, quota: { known: true, list, pages: pages.arrange(list) } }; };
const look = (quota, { chat = null, tab = null, t = zh } = {}) => quotaPart.view({ quota, chat, context: null, speed: null, cache: null, link: null, panel: 'quota' }, { t, mine: { tab }, now: NOW });
const names = (view) => view.tabs.map((tab) => tab.name);
const on = (view) => view.tabs.find((tab) => tab.on)?.name;
const chatOf = (agent, host = 'local') => ({ id: 'c', kind: 'session', agent, host });
/** 只看并没并：[[哪几份], …]。 */
const groups = (list, pages = createPages({ now: () => NOW })) => pages.arrange(list).map(({ ids }) => ids);

test('九份并成六页：同一个号一页，没有同名的就不写“远端”“网关”，订阅在前、余额在后、没用过的最后', () => {
  const { quota } = book(nine());
  assert.deepEqual(names(look(quota)), ['Claude', 'Codex', 'Antigravity', 'DeepSeek', 'Hapi', 'Cursor']);
  assert.deepEqual(quota.pages.map(({ ids }) => ids.length), [1, 2, 2, 2, 1, 1]);
  // 账本里的九份一份不少，读数条照旧各看各的主机
  assert.equal(quota.list.length, 9);
});

test('并起来用最新的那份读数，“7 天花了多少”留着', () => {
  const { quota } = book(nine());
  const codex = look(quota, { tab: 'local|codex' });
  assert.deepEqual(codex.rings.map((ring) => [ring.name, ring.left, ring.at]), [['每周', 61, '3 分钟前测的'], ['五小时', 0, '3 分钟前测的']]);
  assert.deepEqual(look(quota, { tab: 'local|deepseek' }).balance, { text: '¥812.40', at: '3 分钟前测的', spent: '$2.50' });
  // 反过来，Orca 那份更新：余额用它的，花了多少还是网关报的
  const { quota: other } = book([purse('deepseek', 811, { at: NOW - MIN }), purse('magpie:deepseek', 812.4, { spent: { currency: 'USD', amount: 2.5 } })]);
  assert.deepEqual(look(other).balance, { text: '¥811.00', at: '1 分钟前测的', spent: '$2.50' });
  // 说不清几点测的，再“新”也不顶掉实测的：Orca 会拿沿用的旧值刷成新时间
  const stale = plan('codex', FAR, { week: 80, at: NOW - MIN });
  for (const item of stale.windows) item.exact = false;
  assert.equal(look(book([plan('codex', 'local', { week: 12, at: NOW - 9 * MIN }), stale]).quota).rings[0].left, 88);
});

test('不该并的：重置时间差出一分钟、比不出来的、不是一家的、网关里的同名订阅', () => {
  const two = (a, b) => groups([a, b]).length;
  assert.equal(two(plan('codex', 'local'), plan('codex', FAR, { shift: 60_000 })), 1, '正好一分钟还算');
  assert.equal(two(plan('codex', 'local'), plan('codex', FAR, { shift: 61_000 })), 2);
  assert.equal(two(plan('codex', 'local'), plan('codex', FAR, { reset: null })), 2, '有一边没有每周的重置时间，说不准');
  assert.equal(two(plan('codex', 'local'), plan('claude', FAR)), 2);
  assert.equal(two(plan('claude', 'local'), plan('magpie:claude', 'local')), 2, '网关里那家 claude 不是自己的订阅');
  // 没有每周的看每月
  const month = (host, shift = 0) => ({ provider: 'cursor', host, balance: null, windows: [slot('monthly', 5, NOW + 9 * DAY + shift, 44_640)] });
  assert.deepEqual([two(month('local'), month(FAR)), two(month('local'), month(FAR, HOUR))], [1, 2]);
});

test('只有余额的：同名、同币种、差一点点才并；差得多、花光了、不同币种的不并', () => {
  const two = (a, b) => groups([a, b]).length;
  assert.equal(two(purse('deepseek', 100), purse('magpie:deepseek', 99.2)), 1);
  assert.equal(two(purse('deepseek', 100), purse('magpie:deepseek', 98.5)), 2);
  assert.equal(two(purse('deepseek', 100), purse('magpie:deepseek', 100, { currency: 'USD' })), 2);
  assert.equal(two(purse('deepseek', 0), purse('magpie:deepseek', 0)), 2, '两边都是零，看不出是不是一个钱包');
  assert.equal(two(purse('deepseek', 100), purse('magpie:hapi', 100)), 2);
  assert.equal(two(purse('deepseek', 100), purse('deepseek', 100, { host: FAR })), 1, '两台主机填的是同一把钥匙');
  assert.equal(two(purse('kimi', 100), plan('magpie:kimi', 'local')), 2, '一边是订阅一边是余额，不是一回事');
});

test('刚过重置时间：两台主机更新有先后，不管谁先，一直是一页', () => {
  for (const [first, second] of [['local', FAR], [FAR, 'local']]) {
    const { pages, clock } = book([plan('codex', 'local'), plan('codex', FAR)]);
    const count = (...items) => pages.arrange(items).length;
    clock.now = NOW + 3 * DAY + MIN;
    const old = (host) => plan('codex', host, { reset: null, week: null, at: null }); // 账本里：过了重置时间、还没有新读数
    const fresh = (host, shift = 0) => plan('codex', host, { week: 0, reset: NOW + 10 * DAY, shift, at: clock.now });
    assert.equal(count(old(first), old(second)), 1);
    assert.equal(count(fresh(first), old(second)), 1);
    // 兑过重置卡那种：旧的一轮还没到头，一边先换了新的重置时间
    assert.equal(count(fresh(first), plan('codex', second, { reset: NOW + 4 * DAY, at: clock.now - MIN })), 1);
    clock.now += MIN;
    assert.equal(count(fresh(first), fresh(second, 900)), 1);
  }
});

test('真换了号：等两边都重新读过还对不上，就分开；Orca 说了换号的马上分开', () => {
  const { pages, clock } = book([plan('codex', 'local'), plan('codex', FAR)]);
  const other = { reset: NOW + 6 * DAY };
  clock.now = NOW + 10 * MIN;
  assert.equal(pages.arrange([plan('codex', 'local', { ...other, at: NOW + 9 * MIN }), plan('codex', FAR)]).length, 1, '远端还是老读数，先不分');
  assert.equal(pages.arrange([plan('codex', 'local', { ...other, at: NOW + 14 * MIN }), plan('codex', FAR)]).length, 1, '只有一边在更新，再等等');
  assert.equal(pages.arrange([plan('codex', 'local', { ...other, at: NOW + 14 * MIN }), plan('codex', FAR, { at: NOW + 13 * MIN })]).length, 2);
  // 余额差出一成、两边都重新读过才分；充值的那一会儿不分
  const wallet = book([purse('deepseek', 100), purse('magpie:deepseek', 100)]).pages;
  assert.equal(wallet.arrange([purse('deepseek', 600, { at: NOW }), purse('magpie:deepseek', 100)]).length, 1);
  assert.equal(wallet.arrange([purse('deepseek', 598, { at: NOW + MIN }), purse('magpie:deepseek', 590, { at: NOW + MIN })]).length, 1);
  assert.equal(wallet.arrange([purse('deepseek', 598, { at: NOW + 2 * MIN }), purse('magpie:deepseek', 100, { at: NOW + 2 * MIN })]).length, 1);
  assert.equal(wallet.arrange([purse('deepseek', 597, { at: NOW + 3 * MIN }), purse('magpie:deepseek', 99, { at: NOW + 3 * MIN })]).length, 2);
  // 号的代号变了，不沿用以前认的
  const told = createPages({ now: () => NOW });
  const tags = (tag) => new Map([['local|codex', tag], [`${FAR}|codex`, 'A']]);
  assert.equal(told.arrange([plan('codex', 'local'), plan('codex', FAR)], tags('A')).length, 1);
  const pages2 = told.arrange([plan('codex', 'local', { ...other, at: NOW }), plan('codex', FAR)], tags('B'));
  assert.equal(pages2.length, 2);
  assert.ok(!JSON.stringify(pages2).includes('"A"') && !JSON.stringify(pages2).includes('"B"'), '代号不进页面');
});

test('后台重开，认过的、用过的都还记得；记的东西写坏了也不碍事', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'suite-pages-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, 'quota-pages.json');
  const open = (now = NOW) => createPages({ file, now: () => now });
  open().arrange([plan('codex', 'local'), plan('codex', FAR), cursor]);
  const reset = NOW + 3 * DAY + MIN;
  const after = [plan('codex', 'local', { short: 0, week: 0, reset: reset + 7 * DAY, at: reset }), plan('codex', FAR, { reset: null, week: null, short: 0 }), purse('deepseek', 5)];
  assert.deepEqual(groups(after, open(reset)), [['local|codex', `${FAR}|codex`], ['local|deepseek']], '重置后归了零也算用过，还在前面');
  fs.writeFileSync(file, '{"version":1,"pairs":7');
  assert.deepEqual(groups(after, open(reset)).length, 3, '忘了就重新认');
  assert.ok(open(reset).arrange(after).length);
});

test('顺序是定的：账本里谁先谁后、对话是哪家的、在哪台主机，都不影响', () => {
  const list = nine();
  const want = names(look(book(list).quota));
  for (let i = 0; i < 20; i += 1) {
    const mixed = list.map((item, n) => [(n * 7 + i * 5) % 11, n, item]).sort((a, b) => a[0] - b[0] || a[1] - b[1]).map(([, , item]) => item);
    assert.deepEqual(names(look(book(mixed).quota)), want);
  }
  for (const chat of [null, chatOf('codex'), chatOf('claude', FAR), chatOf('cursor')]) assert.deepEqual(names(look(book(list).quota, { chat })), want);
});

test('从本机和远端的对话打开，都落在并好的那一页；读数条还是各看各的主机，一个数不少', () => {
  const { quota } = book(nine());
  for (const [agent, name] of [['codex', 'Codex'], ['antigravity', 'Antigravity'], ['claude', 'Claude']]) for (const host of ['local', FAR]) assert.equal(on(look(quota, { chat: chatOf(agent, host) })), name, `${agent} ${host}`);
  assert.equal(on(look(quota, { chat: chatOf('没听过') })), 'Claude', '没有这一家就停在第一页');
  const settings = { readouts: ['quota'] };
  const strip = (host, agent = 'codex', id = 'gpt-6') => gauges.view({ context: null, speed: null, cache: null, options: { model: { id, label: id }, models: [], efforts: [], effortsKnown: true }, link: 'live', chat: chatOf(agent, host), quota, settings, panel: null }, { t: zh, now: NOW }).quota.map((item) => [item.name, item.left]);
  assert.deepEqual(strip('local'), [['五小时', 0], ['每周', 62]]);
  assert.deepEqual(strip(FAR), [['五小时', 0], ['每周', 61]]);
  assert.deepEqual(strip('local', 'claude', 'claude-opus-5-6'), [], '本机没登 Claude，不拿远端的充数');
});

test('停在哪一页就一直在哪一页：并起来、分开、改挂到别的主机、前面插进新的，都不跳', () => {
  const mine = plan('codex', 'local');
  const far = plan('codex', FAR);
  const split = plan('codex', FAR, { shift: 9 * HOUR });
  const claude = plan('claude', FAR, { reset: NOW + 5 * DAY });
  const stay = (tab, list) => { const view = look(book(list).quota, { tab, chat: chatOf('claude', FAR) }); return [on(view), view.aim]; };
  assert.deepEqual(stay(`${FAR}|codex`, [far]), ['Codex', `${FAR}|codex`]);
  assert.deepEqual(stay(`${FAR}|codex`, [claude, mine, far]), ['Codex', 'local|codex'], '并起来了');
  assert.deepEqual(stay(`${FAR}|codex`, [claude, mine, split]), ['Codex · 远端', `${FAR}|codex`], '又分开了');
  assert.deepEqual(stay('local|codex', [claude, mine, split]), ['Codex', 'local|codex']);
  assert.deepEqual(stay('local|codex', [claude, far]), ['Codex', `${FAR}|codex`], '自己配的接口认出是远端的号，本机那页没了');
});

test('名字分不清才写是哪来的；几台远端各登各的，编上号', () => {
  const tabs = (list, t) => names(look(book(list).quota, { t }));
  const more = (host, days) => plan('claude', host, { reset: NOW + days * DAY });
  assert.deepEqual(tabs([more(FAR, 5)]), ['Claude']);
  assert.deepEqual(tabs([more('local', 4), more(FAR, 5)]), ['Claude', 'Claude · 远端']);
  assert.deepEqual(tabs([more('local', 4), more(FAR, 5), more('c-far', 6), more('source', 3), plan('magpie:claude', 'local')]), ['Claude', 'Claude · 远端', 'Claude · 远端 2', 'Claude · 网关', 'Claude · 自己的接口']);
  assert.deepEqual(tabs([purse('deepseek', 9), purse('magpie:deepseek', 70)], en), ['DeepSeek', 'DeepSeek · Gateway']);
});

test('和两个圈一模一样的不再写成小字；组名只写一次，认得的写中文，不认得的照原文', () => {
  const { quota } = book(nine());
  const page = look(quota, { tab: 'local|antigravity' });
  assert.deepEqual(page.rings.map((ring) => [ring.name, ring.left]), [['每周', 83], ['五小时', 96]]);
  assert.deepEqual(page.rest.map((ring) => [ring.group, ring.name, ring.left]), [['Claude 和 GPT', '每周', 100], ['Claude 和 GPT', '五小时', 100]]);
  assert.deepEqual(look(quota, { tab: 'local|antigravity', t: en }).rest.map((ring) => [ring.group, ring.name]), [['Claude and GPT', 'Weekly'], ['Claude and GPT', '5 hours']]);
  // Cursor 三个全一样：只剩一个圈
  const idle = look(quota, { tab: 'local|cursor' });
  assert.deepEqual([idle.rings.map((ring) => [ring.name, ring.left]), idle.rest], [[['每月', 100]], []]);
  // 用起来、数不一样了，就各写各的
  const busy = { ...cursor, windows: cursor.windows.map((item, i) => ({ ...item, used: [10, 30, 5][i] })) };
  const used = look(book([busy]).quota);
  assert.deepEqual([used.rings, used.rest].map((list) => list.map((ring) => [ring.name, ring.left])), [[['每月', 90], ['其他模型', 95]], [['Cursor 模型', 70]]]);
  // 用量一样、重置时间不一样，不算一样
  const near = { ...busy, windows: busy.windows.map((item, i) => ({ ...item, used: 10, resetsAt: item.resetsAt + i * HOUR })) };
  assert.equal(look(book([near]).quota).rest.length, 1);
  const odd = { provider: 'antigravity', host: 'local', balance: null, windows: [slot('weekly', 1, NOW + DAY, 10_080), slot('Banana Pool · Daily', 7, NOW + HOUR, 1440, { group: 'Banana Pool' }), slot('Solo', 9, NOW + HOUR, 0, { group: 'Solo' }), slot('session', 2, NOW + HOUR, 300)] };
  assert.deepEqual(look(book([odd]).quota).rest.map((ring) => [ring.group, ring.name]), [['Banana Pool', 'Daily'], [null, 'Solo']]);
});

test('从 Orca 报上来到面板，整条路走一遍：远端晚一步连上，也只有一页', () => {
  const clock = { now: NOW };
  const [accounts, ledger, pages] = [createAccounts, createQuotaLedger, createPages].map((make) => make({ now: () => clock.now }));
  const row = (host, readAt, used, shift = 0) => ({ provider: 'codex', host, account: 'system', source: 'oauth', status: 'ok', readAt, windows: [{ name: 'session', used: 10, minutes: 300, resetsAt: NOW + 2 * HOUR }, { name: 'weekly', used, minutes: 10_080, resetsAt: NOW + 2 * DAY + shift }] });
  const round = (...rows) => { ledger.take(accounts.assign(rows).rows); const current = accounts.current(); const quota = ledger.view(current); return { ...quota, pages: pages.arrange(quota.list, current) }; };
  const seen = (quota) => quota.pages.map((page) => [page.ids.length, page.windows.find((item) => item.name === 'weekly').used]);
  assert.deepEqual(seen(round(row('local', NOW - MIN, 20))), [[1, 20]]);
  assert.deepEqual(seen(round(row('local', NOW - MIN, 20), row(FAR, NOW, 21, 1000))), [[2, 21]]);
  clock.now = NOW + 2 * DAY + 5000; // 两边都刚过重置时间
  assert.deepEqual(seen(round()), [[2, null]]);
  clock.now += MIN;
  const next = { ...row(FAR, clock.now, 1), windows: [{ name: 'weekly', used: 1, minutes: 10_080, resetsAt: NOW + 9 * DAY }] };
  assert.deepEqual(seen(round(next)), [[2, 1]], '远端先有了新读数');
});

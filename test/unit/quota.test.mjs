import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { quotaRows } from '../../src/page/adapter/collect.js';
import quotaPart from '../../src/parts/quota.js';
import { createPages } from '../../src/daemon/pages.mjs';
import { createAccounts, createQuotaLedger, fetchUserQuota, readUserQuota } from '../../src/daemon/quota.mjs';

const at = (hhmm) => new Date(`2026-12-25T${hhmm}:00+08:00`).getTime();
const RESET_5H = at('20:50');
const RESET_7D = new Date('2026-12-29T09:00:00+08:00').getTime();

/** 一份读数，五小时和每周两个窗口。 */
const reading = (source, readAt, session, weekly, { reset5 = RESET_5H, reset7 = RESET_7D, account = 'A', ...rest } = {}) => ({
  provider: 'claude', host: 'local', account, source, status: 'ok', readAt, ...rest,
  windows: [{ name: 'session', used: session, minutes: 300, resetsAt: reset5 }, { name: 'weekly', used: weekly, minutes: 10080, resetsAt: reset7 }],
});

function open(clock, file = null) {
  const ledger = createQuotaLedger({ file, now: () => clock.now });
  const show = (name, account = 'A') => ledger.view(new Map([['local|claude', account]])).list[0]?.windows.find((slot) => slot.name === name);
  return { ledger, show };
}

// 模拟用户 15:59 重置了额度，每周实测已用 12，Orca 到 16:51 还报 80。
test('兑过重置卡：每周显示 12，关掉重开三次、后台重启三次还是 12', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'suite-quota-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, 'quota.json');
  const measured = reading('oauth', at('16:49'), 85, 12);
  const live = reading('live-session', at('16:51'), 87, 80);
  for (const order of [[measured, live], [live, measured]]) {
    fs.rmSync(file, { force: true });
    const clock = { now: at('16:52') };
    const { ledger, show } = open(clock, file);
    for (const row of order) ledger.take([row]);
    assert.equal(show('weekly').used, 12);
    assert.equal(show('weekly').at, at('16:49'), '写明是几点测的');
    assert.equal(show('weekly').from, 'measured');
    for (let i = 1; i <= 3; i += 1) { // 每次打开面板都会再读一遍 Orca，它的 updatedAt 一直在刷新
      clock.now += 60_000;
      ledger.take([{ ...live, readAt: clock.now }]);
      assert.equal(show('weekly').used, 12, `第 ${i} 次打开`);
    }
    for (let i = 1; i <= 3; i += 1) {
      const again = open(clock, file);
      again.ledger.take([{ ...live, readAt: clock.now }]);
      assert.equal(again.show('weekly').used, 12, `第 ${i} 次重启`);
    }
  }
});

test('兑卡之前就在看着：五小时跟着会话走，每周守住实测', () => {
  const clock = { now: at('16:40') };
  const { ledger, show } = open(clock);
  ledger.take([reading('live-session', at('16:40'), 84, 80)]);
  assert.deepEqual([show('weekly').used, show('weekly').from, show('weekly').exact], [80, 'session', false], '没有实测时用会话的，并说明时间不准');
  clock.now = at('16:49');
  ledger.take([reading('oauth', at('16:49'), 85, 12)]);
  clock.now = at('16:51');
  ledger.take([reading('live-session', at('16:51'), 87, 80)]);
  assert.deepEqual([show('session').used, show('session').from, show('session').at], [87, 'session', at('16:51')], '五小时真的变了，是新读数');
  assert.deepEqual([show('weekly').used, show('weekly').from], [12, 'measured']);
  // 另一个老会话还停在兑卡之前，又报上来 81：重置时间相同、比实测高，不信。
  clock.now = at('16:55');
  ledger.take([reading('live-session', at('16:55'), 87, 81)]);
  assert.equal(show('weekly').used, 12);
  // 新会话报 13：掉下来了，说明它是兑卡以后的，往后就跟着它走。
  clock.now = at('17:05');
  ledger.take([reading('live-session', at('17:05'), 88, 13)]);
  assert.deepEqual([show('weekly').used, show('weekly').at], [13, at('17:05')]);
  clock.now = at('17:15');
  ledger.take([reading('live-session', at('17:15'), 88, 14)]);
  assert.equal(show('weekly').used, 14);
  assert.equal(show('session').at, at('17:05'), '五小时这次没变，时间不往后挪');
});

test('进了新的一轮、过了重置时间、换了号', () => {
  const clock = { now: at('16:49') };
  const { ledger, show } = open(clock);
  ledger.take([reading('oauth', at('16:49'), 85, 12)]);
  clock.now = at('20:55'); // 五小时窗口已经重置
  assert.equal(show('session').used, null, '过了重置时间，旧数不能再当真');
  assert.equal(show('weekly').used, 12);
  ledger.take([reading('live-session', at('20:55'), 3, 12, { reset5: at('20:50') + 5 * 3600_000 })]);
  assert.deepEqual([show('session').used, show('session').from], [3, 'session']);
  ledger.take([reading('oauth', at('20:56'), 40, 50, { account: 'B', reset5: at('20:50') + 5 * 3600_000 })]);
  assert.equal(show('weekly', 'B').used, 50, '各号各记各的');
  assert.equal(show('weekly', 'A').used, 12);
});

test('没读成的不记，时间倒着来的实测不盖新的', () => {
  const clock = { now: at('17:00') };
  const { ledger, show } = open(clock);
  ledger.take([reading('oauth', at('16:49'), 85, 12), reading('oauth', at('16:30'), 80, 79), reading('oauth', at('16:59'), 1, 1, { status: 'error' }), reading('oauth', at('16:59'), 1, 1, { status: 'fetching' }), null, { provider: 'claude' }]);
  assert.equal(show('weekly').used, 12);
  assert.equal(show('session').used, 85);
  assert.deepEqual(createQuotaLedger().view(new Map()), { known: true, list: [] });
});

test('账本写坏了从头记，不影响启动', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'suite-quota-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, 'quota.json');
  fs.writeFileSync(file, '{"version":1,"boo');
  const { ledger, show } = open({ now: at('17:00') }, file);
  ledger.take([reading('oauth', at('16:49'), 85, 12)]);
  assert.equal(show('weekly').used, 12);
  assert.ok(!fs.readFileSync(file, 'utf8').includes('@'));
});

test('自己配的额度接口：两种写法都认，说不清几点测的不收', async () => {
  const readAt = '2026-12-25T16:49:00+08:00';
  const simple = readUserQuota({ providers: [{ provider: 'Claude', readAt, windows: [{ name: 'weekly', used: 12, resetsAt: RESET_7D }, { name: '看不懂', used: 1 }] }, { provider: 'codex', windows: [{ name: 'weekly', used: 1 }] }] });
  assert.deepEqual(simple.map((row) => [row.provider, row.readAt, row.windows]), [['claude', at('16:49'), [{ name: 'weekly', used: 12, resetsAt: RESET_7D }]]]);
  const old = readUserQuota({ quota_fetched_at: readAt, quotas: { codex: { windows: [{ name: '5 hours', remaining: 40, resetsAt: readAt }, { name: '7 days', remaining: 90, lane: 'images' }] }, magpie_providers: [{ id: 'claude', windows: [{ slot: 'weekly', remaining_pct: 88 }] }] } });
  assert.deepEqual(old.map((row) => [row.provider, row.windows.map((slot) => [slot.name, slot.used])]), [['codex', [['session', 60]]], ['magpie:claude', [['weekly', 12]]]]);
  const clock = { now: at('16:52') };
  const { ledger, show } = open(clock);
  ledger.take([reading('live-session', at('16:51'), 87, 80), ...simple.map((row) => ({ ...row, account: 'A' }))]);
  assert.equal(show('weekly').used, 12, '它也算直接实测');
  await assert.rejects(fetchUserQuota('http://example.com/q'), /https/);
  const fetchImpl = async () => ({ ok: true, text: async () => JSON.stringify({ providers: [{ provider: 'claude', readAt, windows: [{ name: '5h', used: 5 }] }] }) });
  assert.equal((await fetchUserQuota('http://127.0.0.1:9/q', { fetchImpl }))[0].windows[0].name, 'session');
});

test('刚开机 Orca 还没报出是哪个号：先测到的 12 不会被扔掉', () => {
  const clock = { now: at('16:52') };
  const { ledger, show } = open(clock);
  const accounts = createAccounts({ now: () => clock.now });
  const mine = [{ ...reading('user', at('16:49'), 85, 12), account: null }];
  ledger.take(accounts.adopt(mine)); // Orca 这时什么都还没给
  assert.equal(ledger.view(accounts.current()).list[0].windows[1].used, 12);
  clock.now = at('16:53');
  const { rows, learned } = accounts.assign([reading('live-session', at('16:53'), 87, 80)]);
  assert.equal(learned, true);
  ledger.take([...accounts.adopt(mine), ...rows]);
  assert.equal(accounts.current().get('local|claude'), 'A');
  assert.equal(show('weekly').used, 12);
  // Orca 偶尔不写号，还算在原来那个头上，也不算换号。
  assert.deepEqual(accounts.assign([reading('live-session', at('16:54'), 87, 80, { account: '' })]).rows[0].account, 'A');
  assert.equal(accounts.adopt(mine).length, 1);
  // 真的换了号：换之前测的不能算在新号头上。
  clock.now = at('17:00');
  assert.equal(accounts.assign([reading('oauth', at('17:00'), 1, 2, { account: 'B' })]).learned, false);
  assert.deepEqual(accounts.adopt(mine), []);
  assert.equal(accounts.adopt([{ ...mine[0], readAt: at('17:01') }])[0].account, 'B');
});

test('条目自己的测量时间优先：换号前测的旧数，不能靠外层的新时间混到新号头上', () => {
  const payload = (own, outer = '2026-12-25T17:05:00+08:00') => ({
    quota_fetched_at: outer, // 整份拼好的时间
    quotas: {
      cc_pro: { ...own, h5: { remaining_pct: 15, reset_at: RESET_5H }, weekly: { remaining_pct: 88, reset_at: RESET_7D } },
      codex: { ...own, windows: [{ name: '7 days', remaining: 60 }] },
      magpie_providers: [{ id: 'kimi', ...own, windows: [{ slot: 'weekly', remaining_pct: 70 }] }],
    },
  });
  const clock = { now: at('16:40') };
  const accounts = createAccounts({ now: () => clock.now });
  accounts.assign([reading('oauth', at('16:40'), 1, 2, { account: 'A' })]);
  clock.now = at('17:00'); // 这时换了号
  accounts.assign([reading('oauth', at('17:00'), 1, 2, { account: 'B' })]);
  const claude = (own, outer) => accounts.adopt(readUserQuota(payload(own, outer)).filter((row) => row.provider === 'claude'));

  assert.deepEqual(claude({ fetched_at: '2026-12-25T16:30:00+08:00' }), [], '换号前测的，外层时间再新也不收');
  const [fresh] = claude({ fetched_at: '2026-12-25T17:02:00+08:00' });
  assert.deepEqual([fresh.account, fresh.readAt, fresh.windows.map((slot) => slot.used)], ['B', at('17:02'), [85, 12]], '换号后测的照收，时间用它自己的');
  assert.equal(claude({})[0].readAt, at('17:05'), '自己没写才用外层的');

  // 自定义额度接口里三种写法都有：cc_pro 是 fetched_at，codex 是 readAt，网关各家是 read_at。
  const times = (own) => readUserQuota(payload(own)).map((row) => [row.provider, row.readAt]);
  for (const key of ['fetched_at', 'readAt', 'read_at']) {
    assert.deepEqual(times({ [key]: '2026-12-25T16:30:00+08:00' }), [['codex', at('16:30')], ['magpie:kimi', at('16:30')], ['claude', at('16:30')]], key);
    assert.deepEqual(times({ [key]: null }), [], `${key} 写着 null 是没测过，不拿外层的顶`);
  }
  assert.deepEqual(times({ fetched_at: '看不懂' }), [], '写了却看不懂，也不拿外层的顶');
  assert.equal(times({ fetched_at: null, read_at: '2026-12-25T16:30:00+08:00' }).length, 3, '有一个写法有数就用它');
});

test('网关里也有一家叫 claude：和订阅的 claude 分开记，谁也不顶谁', () => {
  const clock = { now: at('17:10') };
  const { ledger } = open(clock);
  const accounts = createAccounts({ now: () => clock.now });
  const { rows } = accounts.assign([reading('live-session', at('17:09'), 87, 80)]);
  const payload = {
    quotas: {
      cc_pro: { fetched_at: '2026-12-25T17:00:00+08:00', weekly: { remaining_pct: 88, reset_at: RESET_7D } },
      // 网关这家测得更晚，要是记在同一个名下，就会把订阅的 12 顶成 70。
      magpie_providers: [{ id: 'claude', read_at: '2026-12-25T17:08:00+08:00', windows: [{ slot: 'weekly', remaining_pct: 30, reset_at: RESET_7D }] }],
    },
  };
  for (const order of [1, -1]) {
    ledger.take([...accounts.adopt(readUserQuota(payload)).sort((a, b) => order * (a.provider < b.provider ? -1 : 1)), ...rows]);
    const weekly = Object.fromEntries(ledger.view(accounts.current()).list.map((item) => [item.provider, item.windows.find((slot) => slot.name === 'weekly').used]));
    assert.deepEqual(weekly, { claude: 12, 'magpie:claude': 70 });
  }
});

test('只有余额的那几家：余额一路带到页面，换号以后不给看旧号的', () => {
  const rows = quotaRows({ deepseek: { provider: 'deepseek', status: 'ok', updatedAt: at('12:00'), session: null, weekly: null, prepaidBalance: { available: true, entries: [{ currencyCode: 'USD', total: 3.5, granted: 0, toppedUp: 3.5 }] } } }, 'local');
  assert.deepEqual(rows[0].balance, [{ currency: 'USD', amount: 3.5 }]);
  const ledger = createQuotaLedger({ now: () => at('12:01') });
  ledger.take(rows);
  assert.deepEqual(ledger.view(new Map([['local|deepseek', '']])).list, [{ provider: 'deepseek', host: 'local', windows: [], balance: { list: [{ currency: 'USD', amount: 3.5 }], at: at('12:00') } }]);
  assert.deepEqual(ledger.view(new Map([['local|deepseek', 'other']])).list, []);
});

// ── 自定义额度接口里只有余额的那几家 ─────────────────────────────

const GATEWAYS = {
  quota_fetched_at: '2026-12-25T17:05:00+08:00',
  quotas: { magpie_providers: [
    { id: 'codex', kind: 'subscription', read_at: '2026-12-25T17:00:00+08:00', windows: [{ slot: 'weekly', remaining_pct: 50 }] },
    { id: 'deepseek', kind: 'balance', windows: [], balance_value: 1001.75, currency: 'CNY', cost_7d_actual: 1.98, cost_7d_currency: 'USD', read_at: '2026-12-25T17:00:00+08:00' },
    { id: 'hapi', kind: 'balance', windows: [], balance_value: 57.5, currency: 'USD', cost_7d_actual: null, cost_7d_currency: null, read_at: '2026-12-25T17:01:00+08:00' },
    { id: 'none', kind: 'balance', windows: [], balance_value: null, currency: 'USD', read_at: '2026-12-25T17:00:00+08:00' },
    { id: 'when', kind: 'balance', windows: [], balance_value: 3, currency: 'USD', read_at: null },
    { id: 'what', kind: 'balance', windows: [], balance_value: 3, currency: null, read_at: '2026-12-25T17:00:00+08:00' },
  ] },
};

test('自定义额度接口里只有余额的那几家：余额和 7 天花了多少一路带到面板，两样币种可以不同；说不清是多少、什么钱、几点测的不收', () => {
  const rows = readUserQuota(GATEWAYS);
  assert.deepEqual(rows.map((row) => row.provider), ['magpie:deepseek', 'magpie:hapi']);
  const accounts = createAccounts({ now: () => at('17:06') });
  const ledger = createQuotaLedger({ now: () => at('17:06') });
  ledger.take(accounts.adopt(rows));
  const quota = ledger.view(accounts.current());
  quota.pages = createPages({ now: () => at('17:06') }).arrange(quota.list, accounts.current());
  assert.deepEqual(quota.list.map(({ provider, host, balance }) => [provider, host, balance]), [
    ['magpie:deepseek', 'local', { list: [{ currency: 'CNY', amount: 1001.75 }], at: at('17:00'), spent: { currency: 'USD', amount: 1.98 } }],
    ['magpie:hapi', 'local', { list: [{ currency: 'USD', amount: 57.5 }], at: at('17:01') }],
  ]);
  const page = (tab) => quotaPart.view({ quota, chat: null, context: null, speed: null, cache: null, link: null, panel: 'quota' }, { t: (zh) => zh, mine: { tab, aim: null }, now: at('17:06') });
  assert.deepEqual(page('local|magpie:deepseek').balance, { text: '¥1,001.75', at: '6 分钟前测的', spent: '$1.98' });
  assert.deepEqual(page('local|magpie:hapi').balance, { text: '$57.50', at: '5 分钟前测的', spent: null }, '没报花了多少就不写，不写 0');
  assert.deepEqual(page().tabs.map((tab) => tab.name), ['DeepSeek', 'Hapi'], '没有同名的就不写“网关”');
});

test('自己写的接口也能只报余额', () => {
  const [row] = readUserQuota({ providers: [{ provider: 'DeepSeek', readAt: '2026-12-25T17:00:00+08:00', balance: { amount: 12, currency: 'USD' }, spent7d: { amount: 0, currency: 'USD' } }] });
  assert.deepEqual([row.provider, row.windows, row.balance, row.spent], ['deepseek', [], [{ currency: 'USD', amount: 12 }], { currency: 'USD', amount: 0 }]);
});

test('额度接口的网址：https、本机、内网 IP 的 http 都行；公网的 http、内网的域名照旧拒收', async () => {
  const fetchImpl = async () => ({ ok: true, text: async () => JSON.stringify(GATEWAYS) });
  const ok = async (url) => (await fetchUserQuota(url, { fetchImpl }).catch((error) => { assert.match(error.message, /https/); return null; })) !== null;
  for (const url of ['https://example.com/q', 'http://127.0.0.1:9/q', 'http://localhost:9/q', 'http://[::1]:9/q', 'http://100.64.0.1/q', 'http://100.127.255.254:8080/q', 'http://10.1.2.3/q', 'http://172.16.0.1/q', 'http://172.31.9.9/q', 'http://192.168.1.2/q', 'http://[fd7a:115c:a1e0::1]/q']) assert.equal(await ok(url), true, url);
  for (const url of ['http://example.com/q', 'http://100.63.255.255/q', 'http://100.128.0.1/q', 'http://172.32.0.1/q', 'http://11.0.0.1/q', 'http://192.169.0.1/q', 'http://8.8.8.8/q', 'http://169.254.169.254/q', 'http://[2001:db8::1]/q', 'http://box.tail1234.ts.net/q', 'http://10.1.2.3.example.com/q', 'ftp://10.1.2.3/q']) assert.equal(await ok(url), false, url);
});

// ── 自定义额度接口报的号是哪台主机上的 ───────────────────────────────

const FAR = 'far-host';
const TZ = 7 * 86_400_000;
/** Orca 在某台主机上报的一份。 */
const orca = (host, { provider = 'claude', account = 'A', weekly = RESET_7D, used = 80, now = '17:09' } = {}) => ({ ...reading('live-session', at(now), 87, used, { account }), provider, host, windows: [{ name: 'session', used: 87, resetsAt: RESET_5H }, ...(weekly === null ? [] : [{ name: 'weekly', used, resetsAt: weekly }])] });
const mine = (over = {}) => readUserQuota({ providers: [{ provider: 'claude', readAt: '2026-12-25T17:08:00+08:00', windows: [{ name: 'session', used: 85, resetsAt: RESET_5H }, { name: 'weekly', used: 12, resetsAt: RESET_7D + 900 }], ...over }] });

/** 按后台那样走一遍：先记下 Orca 报的，再认自己配的接口。返回面板里有哪几页、每周各是多少。 */
function books() {
  const clock = { now: at('17:10') };
  const accounts = createAccounts({ now: () => clock.now });
  const { ledger } = open(clock);
  return {
    clock, accounts,
    round(orcaRows, own) {
      const { rows, learned } = accounts.assign(orcaRows);
      ledger.take([...accounts.adopt(own), ...rows]);
      const pages = Object.fromEntries(ledger.view(accounts.current()).list.map((item) => [`${item.host}|${item.provider}`, item.windows.find((slot) => slot.name === 'weekly')?.used]));
      return { pages, learned };
    },
  };
}

test('自定义额度接口和远端主机报的是同一个号：每周的重置时间对得上，就算在那台主机头上，不多出一页', () => {
  const { round, accounts, clock } = books();
  assert.deepEqual(round([orca(FAR)], mine()).pages, { [`${FAR}|claude`]: 12 }, '远端那页用上了实测的数');
  // 那台主机断开了，还算它的，不跳回本机
  assert.deepEqual(round([], mine()).pages, { [`${FAR}|claude`]: 12 });
  // 过了重置时间、还没有新读数，一时比不出来：照上次认的
  clock.now = RESET_7D + 60_000;
  assert.deepEqual(accounts.adopt(mine()).map((row) => row.host), [FAR]);
});

test('远端主机晚一步才连上：先单独一页，认出来以后并过去，不留下旧的那页', () => {
  const { round } = books();
  assert.deepEqual(round([], mine()).pages, { 'local|claude': 12 });
  const { pages, learned } = round([orca(FAR)], mine());
  assert.equal(learned, true, '后台要知道该重新认一遍');
  assert.deepEqual(pages, { [`${FAR}|claude`]: 12 });
});

test('说不准就不并：重置时间对不上、那边没报每周的，照旧单独一页', () => {
  assert.deepEqual(books().round([orca(FAR, { weekly: RESET_7D + 3600_000 })], mine()).pages, { [`${FAR}|claude`]: 80, 'local|claude': 12 });
  assert.deepEqual(books().round([orca(FAR, { weekly: null })], mine()).pages, { [`${FAR}|claude`]: undefined, 'local|claude': 12 });
  assert.deepEqual(books().round([orca(FAR, { provider: 'codex' })], mine()).pages, { [`${FAR}|codex`]: 80, 'local|claude': 12 }, '不是一家的不比');
});

test('本机登的是另一个号：自定义额度接口的数既不混进本机那页，也不丢；两边同一个号就都用上', () => {
  const other = orca('local', { account: 'B', weekly: RESET_7D - TZ / 2, used: 33 });
  assert.deepEqual(books().round([other, orca(FAR)], mine()).pages, { 'local|claude': 33, [`${FAR}|claude`]: 12 });
  assert.deepEqual(books().round([other], mine()).pages, { 'local|claude': 33, 'source|claude': 12 }, '远端没连着时单独一页');
  assert.deepEqual(books().round([orca('local'), orca(FAR)], mine()).pages, { 'local|claude': 12, [`${FAR}|claude`]: 12 });
  // 换了号，重置时间明摆着不一样了，就不再算它的
  const { round, clock } = books();
  round([orca(FAR)], mine());
  clock.now = at('17:20');
  assert.deepEqual(round([orca(FAR, { account: 'C', weekly: RESET_7D + 7200_000, used: 5, now: '17:20' })], mine({ readAt: '2026-12-25T17:21:00+08:00' })).pages, { [`${FAR}|claude`]: 5, 'local|claude': 12 });
});

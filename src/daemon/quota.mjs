// 额度的账：每个窗口（五小时、每周……）各记各的，什么时候、从哪里测到的。
//
// 为什么这么麻烦：Orca 的读数来源是 live-session（会话顺带报上来的）时，每次只更新刚报的那个窗口，
// 另一个沿用旧值，整份的 updatedAt 却刷成最新。照整份的时间比新旧，兑过重置卡以后就会把
// 每周已用 12% 显示成 80%。所以：
//   1. 每个窗口自己记时间和来源，不看整份的时间
//   2. live-session 的某个窗口，值或重置时间和上次看到的不一样，才算有了新读数
//   3. 直接实测的优先；实测旧了就写明是几点测的，不拿沿用的旧值顶上
//   4. 重置时间相同、实测更低，说明中途兑过重置卡，以实测为准
// “直接实测”有两种：Orca 自己去查的（来源不是 live-session，混进任何一个会话窗口它都会改标成 live-session），
// 和用户自己配的额度接口。
import fs from 'node:fs';
import { BlockList, isIP } from 'node:net';
import { GATEWAY } from '../shared/names.mjs';
import { writeAtomic } from './files.mjs';
import { scrub } from './log.mjs';

const SAME_RESET_MS = 60_000; // 同一次重置，各家报的时间会差几秒
const KEEP_MS = 40 * 24 * 3600_000;

const number = (x) => (typeof x === 'number' && Number.isFinite(x) ? x : null);
const word = (x, max = 60) => (typeof x === 'string' && x ? scrub(x).slice(0, max) : null);
const percent = (x) => Math.min(100, Math.max(0, Math.round(x * 10) / 10));

/** 一笔钱。说不清是什么钱、多少的不要。 */
const coins = (item) => { const [currency, amount] = [word(item?.currency, 8), number(item?.amount)]; return currency && amount !== null ? [{ currency, amount }] : []; };

export const sameReset = (a, b) => a.resetsAt === null || b.resetsAt === null || Math.abs(a.resetsAt - b.resetsAt) <= SAME_RESET_MS;
const later = (a, b) => a.resetsAt !== null && b.resetsAt !== null && a.resetsAt - b.resetsAt > SAME_RESET_MS;
const over = (reading, now) => reading.resetsAt !== null && reading.resetsAt <= now;

/** 拿来认号的那个窗口：每周的，没有就看每月。重置时间各号各是各的。哪边没有、已经过了重置时间，就是 null，比不出来。 */
export function pairOf(mine, theirs, now) {
  for (const name of ['weekly', 'monthly']) {
    const pair = [mine, theirs].map((windows) => windows.find((slot) => slot.name === name && number(slot.resetsAt) !== null && !over(slot, now)));
    if (pair[0] && pair[1]) return pair;
  }
  return null;
}

/** 一个窗口两本账合成一个数。 */
export function chooseReading({ measured, live }, now) {
  const m = measured && !over(measured, now) ? measured : null;
  const l = live && !over(live, now) ? live : null;
  if (!m && !l) return null;
  if (!m) return { ...l, from: 'session' };
  if (!l) return { ...m, from: 'measured' };
  // 重置时间更晚，一定是新的一轮；沿用的旧值不会有。
  if (later(l, m)) return { ...l, from: 'session' };
  // 只有亲眼看到它变过、变在实测之后、又没和实测脱节，才算比实测新。
  if (sameReset(l, m) && l.exact && l.at > m.at && !l.apart) return { ...l, from: 'session' };
  return { ...m, from: 'measured' };
}

export function createQuotaLedger({ file = null, now = Date.now } = {}) {
  const books = new Map(); // 主机|哪家|哪个号|窗口 → { measured, live, facts }
  const purses = new Map(); // 主机|哪家|哪个号 → 余额，只在内存里
  let saved = '';

  if (file) {
    try {
      const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
      if (raw?.version === 1) for (const [key, book] of raw.books) books.set(key, book);
      saved = JSON.stringify([...books]);
    } catch {} // 没有或坏了就从头记
  }

  function takeMeasured(book, reading) {
    if (book.measured && book.measured.at >= reading.at) return;
    book.measured = reading;
    // 手里那份会话读数比实测高，说明它还停在兑重置卡之前，先记它脱节了。
    if (book.live && sameReset(book.live, reading)) book.live = { ...book.live, apart: book.live.used > reading.used };
  }

  function takeLive(book, reading) {
    const last = book.live;
    if (!last) {
      // 头一回见，分不清哪个窗口是刚报的，只能说“不晚于这个时间”。
      book.live = { ...reading, exact: false, apart: Boolean(book.measured && sameReset(reading, book.measured) && reading.used > book.measured.used) };
      return;
    }
    if (last.used === reading.used && (last.resetsAt === reading.resetsAt || (last.resetsAt !== null && reading.resetsAt !== null && sameReset(last, reading)))) return; // 沿用的
    if (reading.at < last.at) return;
    const { measured } = book;
    // 脱节以后，只有掉下来或者进了新的一轮，才算重新对上；没对上之前继续涨也不信。
    const apart = last.apart && !later(reading, last) && reading.used >= last.used
      ? Boolean(measured && sameReset(reading, measured) && reading.used > measured.used)
      : false;
    book.live = { ...reading, exact: true, apart };
  }

  return {
    /**
     * @param rows [{ provider, host, account, source, status, readAt, windows: [{ name, group, used, minutes, resetsAt }] }]
     *             source 为 'live-session' 是会话顺带报的，其他都是实测
     */
    take(rows) {
      for (const row of rows ?? []) {
        const provider = word(row?.provider, 40);
        const at = number(row?.readAt);
        if (!provider || !at || !Array.isArray(row.windows)) continue;
        // 没读成的那一次不记；手里已有的照旧留着，带着它自己的时间。
        if (row.status && row.status !== 'ok') continue;
        const host = word(row.host, 80) ?? 'local';
        const money = (Array.isArray(row.balance) ? row.balance : []).flatMap(coins);
        const [spent = null] = coins(row.spent);
        if (money.length) purses.set([host, provider, word(row.account, 40) ?? ''].join('|'), { host, provider, account: word(row.account, 40) ?? '', balance: money, spent, at: Math.min(at, now()) });
        for (const slot of row.windows.slice(0, 32)) {
          const name = word(slot?.name);
          const used = number(slot?.used);
          if (!name || used === null) continue;
          const key = [host, provider, word(row.account, 40) ?? '', name].join('|');
          const book = books.get(key) ?? { measured: null, live: null, facts: null };
          const reading = { used: percent(used), resetsAt: number(slot.resetsAt), at: Math.min(at, now()) };
          if (row.source === 'live-session') takeLive(book, reading);
          else takeMeasured(book, reading);
          book.facts = { host, provider, account: word(row.account, 40) ?? '', name, group: word(slot.group), minutes: number(slot.minutes), seen: now() };
          books.set(key, book);
        }
      }
      for (const [key, book] of books) if (now() - book.facts.seen > KEEP_MS) books.delete(key);
      const text = JSON.stringify([...books]);
      if (file && text !== saved) {
        saved = text;
        writeAtomic(file, `${JSON.stringify({ version: 1, books: [...books] })}\n`);
      }
    },
    /**
     * 给页面看的。current 是这次 Orca 说正在用的号，别的号留在账上但不给看；号的代号不进页面。
     * balance 只有按量付费的几家有：{ list: [{ currency, amount }], at }，别的是 null。报了 7 天花了多少的，多一个 spent: { currency, amount }，币种可以和余额不一样
     * @returns {{ known, list: [{ provider, host, balance, windows: [{ name, group, minutes, used, resetsAt, at, exact, from }] }] }}
     *   at 是这个数什么时候测到的；exact 为 false 时只知道不晚于 at；used 为 null 表示已经过了重置时间、还没有新读数
     */
    view(current) {
      const list = new Map();
      for (const { measured, live, facts } of books.values()) {
        const who = `${facts.host}|${facts.provider}`;
        if (current && (current.get(who) ?? null) !== facts.account) continue;
        const pick = chooseReading({ measured, live }, now());
        if (!list.has(who)) list.set(who, { provider: facts.provider, host: facts.host, balance: null, windows: [] });
        list.get(who).windows.push({
          name: facts.name, group: facts.group, minutes: facts.minutes,
          used: pick?.used ?? null, resetsAt: pick?.resetsAt ?? null, at: pick?.at ?? null, exact: pick ? pick.from === 'measured' || pick.exact : false, from: pick?.from ?? null,
        });
      }
      for (const { host, provider, account, balance, spent, at } of purses.values()) {
        const who = `${host}|${provider}`;
        if (current && (current.get(who) ?? null) !== account) continue;
        if (!list.has(who)) list.set(who, { provider, host, windows: [] });
        list.get(who).balance = { list: balance, at, ...(spent ? { spent } : {}) };
      }
      return { known: true, list: [...list.values()] };
    },
  };
}

/**
 * 现在各家用的是哪个号。只拿代号分账，不知道是谁。
 * “一开始不知道，后来知道了”不算换号：不然刚开机时先测到的数，会在 Orca 报出号的那一刻被扔掉。
 *
 * 自己配的接口不说是哪台主机上的号。它多半跑在云服务器上，报的就是那台远端主机登的号；一律算在本机头上，
 * 面板里会多出一页重复的，远端对话也用不上它。所以拿每周（每月）那个窗口的重置时间去对，这个时间各号各是各的：
 *   1. 和哪台主机报的对得上，就算那台的；几台都对得上（登的同一个号），几台都用
 *   2. 一时比不出来（刚过重置时间、那台断开了），照上次认的
 *   3. 都对不上就不并。本机那份明摆着是另一个号时，单独记成一页，免得混进去
 */
export function createAccounts({ now = Date.now } = {}) {
  const using = new Map(); // 主机|哪家 → { tag, since, windows, lent }，since 是换到这个号的时间，没换过是 0；lent 是只有自己配的接口在用
  const homes = new Map(); // 哪家 → 自己配的接口上次算在哪几台头上
  const key = (host, provider) => `${host}|${provider}`;

  /** 两边是不是同一个号：对得上是 true，明摆着对不上是 false，说不准是 null。 */
  function same(mine, theirs) {
    const pair = pairOf(mine, theirs, now());
    return pair && sameReset(...pair);
  }

  function homesOf({ provider, windows }) {
    if (provider.startsWith(GATEWAY)) return ['local'];
    const before = homes.get(provider) ?? [];
    const verdicts = [...using].filter(([who, item]) => !item.lent && who.endsWith(`|${provider}`)).map(([who, item]) => [who.slice(0, -provider.length - 1), same(windows, item.windows)]);
    const mine = verdicts.filter(([host, yes]) => yes ?? before.includes(host)).map(([host]) => host);
    if (mine.length) return mine;
    return verdicts.some(([host, yes]) => host === 'local' && yes === false) ? ['source'] : ['local'];
  }

  return {
    /** Orca 的读数：记下号，没写号的算在现在这个号头上。learned 表示有哪家刚从“不知道”变成“知道”，自己配的那份要重新认一遍。 */
    assign(rows) {
      let learned = false;
      const out = rows.map((row) => {
        const who = key(row.host, row.provider);
        const before = using.get(who);
        if (!before?.tag) learned ||= !before || before.lent || Boolean(row.account);
        if (!before || (row.account && row.account !== before.tag)) using.set(who, { tag: row.account ?? '', since: before?.tag ? now() : 0, windows: [] });
        const item = using.get(who);
        item.lent = false;
        if (row.windows.length) item.windows = row.windows;
        return { ...row, account: item.tag };
      });
      return { rows: out, learned };
    },
    /** 自己配的接口：先认是哪台主机上的，再算在那台现在用的号头上；换号之前测的不要。 */
    adopt(rows) {
      return rows.flatMap((row) => {
        const hosts = homesOf(row);
        // 认到别处去了，原来只有它在用的那一页就不留。
        for (const host of homes.get(row.provider) ?? []) if (!hosts.includes(host) && using.get(key(host, row.provider))?.lent) using.delete(key(host, row.provider));
        homes.set(row.provider, hosts);
        return hosts.flatMap((host) => {
          const who = key(host, row.provider);
          if (!using.has(who)) using.set(who, { tag: '', since: 0, windows: [], lent: true });
          const { tag, since } = using.get(who);
          return row.readAt < since ? [] : [{ ...row, host, account: tag }];
        });
      });
    },
    current: () => new Map([...using].map(([who, { tag }]) => [who, tag])),
  };
}

export const QUOTA_UNKNOWN = { known: false, list: [], pages: [] };

// ── 用户自己配的额度接口 ─────────────────────────────────

const WINDOW_NAMES = [['session', /5\s*-?\s*h|five_hour|session/i], ['weekly', /week|7\s*-?\s*d|seven_day/i], ['monthly', /month|30\s*d/i]];
const nameOf = (slot) => { const text = `${slot.slot ?? ''} ${slot.name ?? ''} ${slot.id ?? ''} ${slot.label ?? ''}`; return WINDOW_NAMES.find(([, test]) => test.test(text))?.[0] ?? null; };
const time = (x) => { const at = typeof x === 'number' ? (x < 1e12 ? x * 1000 : x) : Date.parse(x ?? ''); return Number.isFinite(at) ? at : null; };

function slotOf(slot) {
  const left = number(slot.remaining_pct) ?? number(slot.remaining) ?? (number(slot.remaining_fraction) === null ? null : slot.remaining_fraction * 100);
  const used = number(slot.used) ?? number(slot.used_pct) ?? number(slot.utilization) ?? (left === null ? null : 100 - left);
  const name = nameOf(slot);
  return used === null || !name ? [] : [{ name, used, resetsAt: time(slot.resetsAt ?? slot.resets_at ?? slot.reset_at ?? slot.reset_time) }];
}

/** 条目自己的测量时间，三种写法都认。写着 null 是“没测过”，和没写不一样：不收，也不退到外层。 */
function measuredAt(item, outer = null) {
  const own = [item?.fetched_at, item?.read_at, item?.readAt].filter((x) => x !== undefined);
  return own.length ? own.find((x) => x !== null) ?? null : outer;
}

/**
 * 两种写法都认：
 *   { providers: [{ provider: 'claude', readAt, windows: [{ name: 'weekly', used: 12, resetsAt }] }] }，
 *     按量付费的写 balance: { amount, currency }，可以再加 spent7d: { amount, currency }
 *   旧版用的那种 { quotas: { codex, cc_pro, magpie_providers }, quota_fetched_at }
 *     magpie_providers 里 kind 是 balance 的没有窗口，只有余额和 7 天花了多少
 * 哪家没写什么时候测的就不收：说不清几点的数，不能当实测。
 *
 * 时间先用条目自己的，没写才退到最外层的 quota_fetched_at。外层那个是整份拼好的时间，
 * 某一家这次没查成、沿用旧数时，它会比真正测量的时间新，旧数就会被当成刚测的。
 */
export function readUserQuota(raw) {
  const rows = [];
  const add = (provider, windows, at, purse = null) => {
    const readAt = time(at);
    const slots = (Array.isArray(windows) ? windows : []).filter((slot) => slot && slot.lane !== 'images').flatMap(slotOf);
    const balance = coins(purse?.balance);
    if (typeof provider !== 'string' || !readAt || !(slots.length || balance.length)) return;
    rows.push({ provider: provider.toLowerCase(), host: 'local', account: null, source: 'user', status: 'ok', readAt, windows: slots, ...(balance.length ? { balance, spent: coins(purse.spent)[0] ?? null } : {}) });
  };
  for (const item of Array.isArray(raw?.providers) ? raw.providers : []) add(item?.provider ?? item?.id, item?.windows, measuredAt(item), { balance: item?.balance, spent: item?.spent7d });
  const quotas = raw?.quotas ?? {};
  const at = raw?.quota_fetched_at;
  add('codex', quotas.codex?.windows, measuredAt(quotas.codex, at));
  for (const item of Array.isArray(quotas.magpie_providers) ? quotas.magpie_providers : []) {
    if (typeof item?.id !== 'string' || item.id === 'codex') continue;
    const purse = item.kind === 'balance' ? { balance: { amount: item.balance_value, currency: item.currency }, spent: { amount: item.cost_7d_actual, currency: item.cost_7d_currency } } : null;
    add(GATEWAY + item.id, item.windows, measuredAt(item, at), purse);
  }
  const pro = quotas.cc_pro ?? quotas.ccPro;
  if (pro) add('claude', [{ ...(pro.five_hour ?? pro.h5), name: 'session' }, { ...(pro.seven_day ?? pro.weekly), name: 'weekly' }], measuredAt(pro, at));
  return rows;
}

// http 不加密，只许走本机和内网：局域网、Tailscale（100.64.0.0/10 和它的 IPv6 段）。
const NEARBY = new BlockList();
for (const [net, bits] of [['127.0.0.0', 8], ['10.0.0.0', 8], ['172.16.0.0', 12], ['192.168.0.0', 16], ['100.64.0.0', 10]]) NEARBY.addSubnet(net, bits, 'ipv4');
for (const [net, bits] of [['::1', 128], ['fc00::', 7]]) NEARBY.addSubnet(net, bits, 'ipv6');

/** 只认直接写 IP 的。域名解到哪说不准，本机的 localhost 除外。 */
function nearby(hostname) {
  const ip = hostname.replace(/^\[|\]$/g, '');
  return hostname === 'localhost' || (isIP(ip) !== 0 && NEARBY.check(ip, isIP(ip) === 6 ? 'ipv6' : 'ipv4'));
}

export async function fetchUserQuota(url, { fetchImpl = fetch, timeoutMs = 10_000 } = {}) {
  const where = new URL(url);
  if (where.protocol !== 'https:' && !(where.protocol === 'http:' && nearby(where.hostname))) throw new Error('额度接口要用 https；http 只收本机和内网的 IP 地址');
  const reply = await fetchImpl(where, { signal: AbortSignal.timeout(timeoutMs), redirect: 'error', headers: { accept: 'application/json' } });
  if (!reply.ok) throw new Error(`额度接口回了 ${reply.status}`);
  const text = await reply.text();
  if (text.length > 2_000_000) throw new Error('额度接口回得太长');
  return readUserQuota(JSON.parse(text));
}

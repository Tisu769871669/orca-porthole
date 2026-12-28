// 额度面板怎么分页：一个号一页。
//
// 账本是一台主机一份，读数条照旧用它。可是本机和云服务器登的常是同一个号，Orca 和网关也会各读一份同一家的余额，
// 照着账本一份一页，面板里就全是重复的。所以在这里并好、排好，页面拿到就画：
//   1. 同一家，每周（没有就看每月）的重置时间差在一分钟以内，是同一个号
//   2. 只有余额的，同名、同币种、余额差不多，是同一个号。两边不是同一刻读的，会差一点点
//   3. 说不准的不并。Orca 报的账号代号不能拿来认：大多写着 system，各台主机都一样
// 认过是同一个号的，先记着：刚过重置时间，两台主机更新有先后；刚充过值，一边还是旧数。一时对不上不算，
// 要等两边都重新读过还对不上，才分开。
import fs from 'node:fs';
import { GATEWAY, bareOf, nameOf } from '../shared/names.mjs';
import { writeAtomic } from './files.mjs';
import { pairOf, sameReset } from './quota.mjs';

const NEAR = 0.01;  // 余额差在这个比例以内，才认成同一个号
const APART = 0.1;  // 已经认过的，差到这么多才算不是：花得快的时候，前后脚读也会差出几分
const DAY_MS = 86_400_000;
const KEEP_DAYS = 40;

// 常用的几家排前面，别的按名字排。
const FIRST = ['claude', 'codex', 'gemini', 'antigravity'];
/** 并成一页以后用谁的名字和编号：本机 Orca 报的最先，再是远端主机、网关、自己配的接口。 */
const rankOf = ({ host, provider }) => (host === 'source' ? 3 : provider.startsWith(GATEWAY) ? 2 : host === 'local' ? 0 : 1);
const idOf = ({ host, provider }) => `${host}|${provider}`;

/** 两份余额是不是一个钱包。花光了的看不出来，是 null。 */
function samePurse(a, b, slack) {
  const [x, y] = [a, b].map(({ list }) => new Map(list.filter(({ amount }) => amount > 0).map(({ currency, amount }) => [currency, amount])));
  if (!x.size || !y.size) return null;
  const both = [...x.keys()].filter((currency) => y.has(currency));
  return both.length === Math.min(x.size, y.size) && both.every((currency) => Math.abs(x.get(currency) - y.get(currency)) <= Math.max(x.get(currency), y.get(currency)) * slack);
}

/** @returns {{ same, at } | null} at 是拿来比的那两个数里，各是几点读的；null 是比不出来 */
function compare(a, b, slack, now) {
  if (a.provider === b.provider) {
    const pair = pairOf(a.windows, b.windows, now);
    if (pair) return { same: sameReset(...pair), at: pair.map((slot) => slot.at) };
  }
  if (bareOf(a.provider) !== bareOf(b.provider) || a.windows.length || b.windows.length || !a.balance || !b.balance) return null;
  const same = samePurse(a.balance, b.balance, slack);
  return same === null ? null : { same, at: [a.balance.at, b.balance.at] };
}

/** 几份里挑一个窗口的读数：有数的、说得准几点测的先来，再挑最新的。 */
const freshest = (slots) => slots.toSorted((a, b) => (b.used !== null) - (a.used !== null) || b.exact - a.exact || b.at - a.at)[0];

function merge(items) {
  const [lead] = items;
  const names = new Set(items.flatMap(({ windows }) => windows.map((slot) => slot.name)));
  const purses = items.flatMap(({ balance }) => balance ?? []).sort((a, b) => a.at - b.at);
  const spent = purses.findLast((purse) => purse.spent)?.spent; // 只有网关那份才报 7 天花了多少
  return {
    id: idOf(lead), ids: items.map(idOf), provider: lead.provider, host: lead.host,
    windows: [...names].map((name) => freshest(items.flatMap(({ windows }) => windows.filter((slot) => slot.name === name)))),
    balance: purses.length ? {
      list: [...new Map(purses.flatMap(({ list }) => list).map((coin) => [coin.currency, coin])).values()], at: purses.at(-1).at, ...(spent ? { spent } : {}),
    } : null,
  };
}

export function createPages({ file = null, now = Date.now } = {}) {
  const pairs = new Map(); // “哪份 哪份” → { off, day }：认过是同一个号。对不上了，off 记当时较新的那个数是几点读的
  const used = new Map();  // 哪份 → { day }：用过的，重置以后归了零也算用过
  let saved = '';

  const text = () => JSON.stringify({ version: 1, pairs: [...pairs], used: [...used] });
  if (file) {
    try {
      const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
      if (raw?.version === 1) for (const [book, rows] of [[pairs, raw.pairs], [used, raw.used]]) for (const [key, item] of rows) book.set(key, item);
      saved = text();
    } catch {} // 没有或坏了就从头认
  }

  /** 这两份现在算不算同一个号。 */
  function joined(a, b, key, day) {
    const known = pairs.get(key);
    const got = compare(a, b, known ? APART : NEAR, now());
    if (got?.same) pairs.set(key, { off: null, day });
    else if (known && got) {
      const off = known.off ?? Math.max(...got.at);
      if (Math.min(...got.at) > off) pairs.delete(key);
      else pairs.set(key, { off, day });
    } else if (known) known.day = day;
    return pairs.has(key);
  }

  function save(day) {
    for (const book of [pairs, used]) for (const [key, item] of book) if (day - item.day > KEEP_DAYS) book.delete(key);
    const next = text();
    if (!file || next === saved) return;
    try { writeAtomic(file, `${next}\n`); saved = next; } catch {} // 没存上不耽误看额度，下次再存
  }

  return {
    /**
     * @param list    账本的 view().list，一台主机一份
     * @param current 现在各家用的是哪个号：主机|哪家 → 代号。换了号就重新认。代号只用来记账，不带进结果
     * @returns [{ id, ids, provider, host, windows, balance }]，顺序是定的；ids 是并进来的那几份，第一个就是 id
     */
    arrange(list, current = new Map()) {
      const day = Math.floor(now() / DAY_MS);
      const items = list.toSorted((a, b) => rankOf(a) - rankOf(b) || (idOf(a) < idOf(b) ? -1 : 1));
      const keyOf = (item) => `${idOf(item)}|${current.get(idOf(item)) ?? ''}`;
      let groups = [];
      for (const item of items) {
        if (used.has(keyOf(item)) || item.windows.some((slot) => slot.used > 0)) used.set(keyOf(item), { day });
        // 用 filter 不用 some：每一对都要比一遍，记着的才是新的
        const kin = groups.filter((group) => group.filter((other) => joined(other, item, `${keyOf(other)} ${keyOf(item)}`, day)).length);
        groups = [...groups.filter((group) => !kin.includes(group)), [...kin.flat(), item]];
      }
      save(day);
      return groups.map((group) => {
        const page = merge(group.sort((a, b) => items.indexOf(a) - items.indexOf(b)));
        const idle = page.windows.every((slot) => slot.used === 0) && !group.some((item) => used.has(keyOf(item)));
        const first = FIRST.indexOf(bareOf(page.provider));
        // 订阅在前，余额在后，一点没用过的放最后
        return { page, order: [page.windows.length ? idle ? 2 : 0 : 1, first < 0 ? FIRST.length : first, nameOf(bareOf(page.provider)), rankOf(page), page.id] };
      }).sort((a, b) => { const i = a.order.findIndex((x, n) => x !== b.order[n]); return i < 0 ? 0 : a.order[i] < b.order[i] ? -1 : 1; }).map(({ page }) => page);
    },
  };
}

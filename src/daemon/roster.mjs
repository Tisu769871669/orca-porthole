// 干活的 agent 名单：谁刚开工、谁在忙、谁在等人、谁做完了、谁正要走。
// 伙伴部件照着它画；最多画几只由部件自己定，这里不截。
//
// Orca 给的是一张张快照，这里把前后两张对一下，补出“刚开工”和“离开”这两步，
// 并且算好下一次该变样是什么时候（nextAt）。时间都由外面传进来，好单独测。
import { scrub } from './log.mjs';

export const STAGES = ['start', 'work', 'wait', 'done', 'leave'];
export const START_MS = 3000;
export const DONE_MS = 8000;
export const LEAVE_MS = 3000;
const STATES = { working: 'work', blocked: 'wait', waiting: 'wait', done: 'done' };
const FRESH_MS = 15_000; // 第一张快照里，这么近才开工的也算刚开工

const number = (x) => (typeof x === 'number' && Number.isFinite(x) ? x : null);
const word = (x, max = 40) => (typeof x === 'string' ? scrub(x).slice(0, max) : null);

export function createRoster() {
  const known = new Map(); // id → { row, state, at }
  let first = true;

  function settle(now) {
    for (const [id, item] of known) {
      if (item.state === 'start' && now - item.at >= START_MS) Object.assign(item, { state: 'work', at: item.at + START_MS });
      if (item.state === 'done' && now - item.at >= DONE_MS) Object.assign(item, { state: 'leave', at: item.at + DONE_MS });
      if (item.state === 'leave' && now - item.at >= LEAVE_MS) known.delete(id);
    }
  }

  function take(rows, now) {
    const seen = new Set();
    for (const row of rows) {
      const real = STATES[row?.state];
      if (!real || typeof row.id !== 'string' || !row.id) continue;
      const id = row.id.slice(0, 200);
      seen.add(id);
      const item = known.get(id);
      const outcome = real === 'done' ? row.outcome === 'failure' ? 'failure' : !row.outcome || row.outcome === 'success' ? 'success' : 'stopped' : null;
      const facts = { session: row.session === true, host: word(row.host, 80) ?? 'local', agent: word(row.agent), title: word(row.title, 60) ?? '', since: number(row.since), outcome };
      if (!item || item.state === 'leave') {
        if (real === 'done') continue; // 没见过它干活，就不替它庆祝
        const fresh = !first || (facts.since !== null && now - facts.since < FRESH_MS);
        known.set(id, { facts, state: real === 'work' && fresh ? 'start' : real, at: now });
        continue;
      }
      item.facts = facts;
      if (real === 'done' ? item.state !== 'done' : real !== (item.state === 'start' ? 'work' : item.state)) {
        // 你自己按停的不庆祝，直接走。
        Object.assign(item, { state: outcome === 'stopped' ? 'leave' : real, at: now });
      }
    }
    // 会话关掉、主机断开：人不见了，让它走，不能一直站在那儿。
    for (const [id, item] of known) if (!seen.has(id) && !['done', 'leave'].includes(item.state)) Object.assign(item, { state: 'leave', at: now });
    first = false;
  }

  return {
    /** @param rows 新快照；没有新快照只是时间到了，就不传 */
    step(rows, now = Date.now()) {
      if (rows) take(rows, now);
      settle(now);
      const list = [...known].map(([id, { facts, state, at }]) => ({ id, state, at, ...facts }));
      const order = ['wait', 'start', 'work', 'done', 'leave'];
      list.sort((a, b) => order.indexOf(a.state) - order.indexOf(b.state) || (a.since ?? 0) - (b.since ?? 0) || (a.id < b.id ? -1 : 1));
      const lasts = { start: START_MS, done: DONE_MS, leave: LEAVE_MS };
      const nextAt = Math.min(...list.filter((item) => lasts[item.state]).map((item) => item.at + lasts[item.state]));
      return {
        table: {
          known: true,
          working: list.filter((item) => item.state === 'start' || item.state === 'work').length,
          waiting: list.filter((item) => item.state === 'wait').length,
          list,
        },
        nextAt: Number.isFinite(nextAt) ? nextAt : null,
      };
    },
  };
}

export const NOBODY_KNOWS = { known: false, working: 0, waiting: 0, list: [] };

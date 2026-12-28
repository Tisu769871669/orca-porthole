// 流池：一个会话一条流，切走了也记得上次的读数，切回来马上就有。
// 最近看过的几个切走以后接着听，切回来连“在想”“在写”都不用等。远端主机重接一条要一秒多，省的就是这个。
import { createFeed } from './feed.js';

// 切走以后还接着听的，最多几个
const KEEP = 4;
// 切走这么久就不听了，读数还记着
const KEEP_MS = 10 * 60_000;
// 一共记着多少个对话的读数
const REMEMBER = 40;

export function createFeeds({ win, orca }) {
  // 会话号 → { feed, users, leftAt }
  const all = new Map();
  let due = Infinity;
  // 全池只挂一个监听：一条流挂一个，对话一多 Orca 那头会嫌太多
  const unhear = orca.onHost?.((id, ready) => { for (const { feed } of [...all.values()]) feed.hostChanged(id, ready); });

  function tidy() {
    const now = win.performance.now();
    const left = [...all].filter(([, item]) => !item.users.size).sort((a, b) => b[1].leftAt - a[1].leftAt); // 刚离开的在前
    left.forEach(([id, { feed, leftAt }], i) => {
      if (i >= KEEP || now - leftAt >= KEEP_MS) feed.rest();
      if (i >= REMEMBER) all.delete(id);
    });
    due = Math.min(...left.filter(([, { feed }]) => feed.awake).map(([, { leftAt }]) => leftAt + KEEP_MS));
  }

  return {
    /** 上次的读数，没听过是空的。 */
    recall: (sessionId) => all.get(sessionId)?.feed.now() ?? {},
    /**
     * 开始听。已经在听的直接接着用，返回时 feed.now() 就是现在的读数。
     * @param onChange 有变化时：fn(这次变了的那几样)
     * @returns {{ feed, close }} close 是切走了，不是不要了
     */
    open(sessionId, { agent, onChange }) {
      let item = all.get(sessionId);
      if (!item) {
        item = { users: new Map(), leftAt: 0 };
        const { users } = item;
        item.feed = createFeed({
          win, orca, sessionId,
          agent: () => [...users.values()].map((ask) => ask()).find(Boolean) ?? null,
          onChange: (patch) => { for (const hear of [...users.keys()]) hear(patch); },
        });
        all.set(sessionId, item);
      }
      const { feed, users } = item;
      // 每次都是新的，同一个函数开两回也分得清
      const hear = (patch) => onChange(patch);
      if (feed.awake) feed.recheck();
      else feed.wake();
      users.set(hear, agent);
      return {
        feed,
        close() {
          if (!users.delete(hear) || users.size) return;
          item.leftAt = win.performance.now();
          tidy();
        },
      };
    },
    /** 到点该放掉的放掉。不自己定时，看页面时顺手叫一声：页面一动不动时，留着几条没动静的流也不费什么。 */
    sweep() { if (win.performance.now() >= due) tidy(); },
    stop() {
      unhear?.();
      for (const { feed } of all.values()) feed.rest();
      all.clear();
    },
  };
}

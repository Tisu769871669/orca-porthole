// 调度器：整个窗口只有这一个动画循环。没人要动就停；窗口失焦、看不见、动静设为静止也停。
// 每秒几次踩得上整拍的（24 的约数、48），都落在同一套整拍上；别的按自己的间隔走。
import { BEAT_MS, EARLY_MS, beatAt } from '../../shared/beat.mjs';

const onGrid = (fps) => { const beats = 1000 / fps / BEAT_MS; return beats === 0.5 || Math.abs(beats - Math.round(beats)) < 1e-6; };

export function createScheduler({ win = window, onError }) {
  const updates = new Map();   // owner → 只跑一次的更新
  const animators = new Set(); // { owner, fn, gap, grid, due, last }
  const stats = { frames: 0, updates: 0, animated: 0 };
  let awake = false;
  let frame = 0;
  let timer = 0;

  const cancel = () => {
    if (frame) win.cancelAnimationFrame(frame);
    if (timer) win.clearTimeout(timer);
    frame = 0;
    timer = 0;
  };

  const wantFrame = () => {
    if (frame) return;
    if (timer) win.clearTimeout(timer);
    timer = 0;
    frame = win.requestAnimationFrame(tick);
  };

  function plan() {
    if (updates.size) return wantFrame();
    if (!awake || !animators.size) return cancel();
    const due = Math.min(...[...animators].map((item) => item.due));
    const wait = due - win.performance.now() - EARLY_MS;
    if (wait <= 4) return wantFrame();
    // 每秒十来次的慢动作不用每帧都醒，睡到点再要一帧。
    if (frame) return;
    if (timer) win.clearTimeout(timer);
    timer = win.setTimeout(wantFrame, wait);
  }

  function tick(now) {
    frame = 0;
    stats.frames += 1;
    const jobs = [...updates];
    updates.clear();
    for (const [owner, job] of jobs) {
      stats.updates += 1;
      try { job(); } catch (error) { onError(owner, 'update', error); }
    }
    if (awake) {
      for (const item of [...animators]) {
        if (!animators.has(item) || item.due - now > EARLY_MS) continue;
        const at = item.grid ? beatAt(now, item.gap) * item.gap : now; // 踩整拍的，时间也给整拍那一刻，一步一步才匀
        const elapsed = item.last === null ? 0 : at - item.last;
        item.last = at;
        item.due = item.grid ? at + item.gap : Math.max(now, item.due + item.gap);
        stats.animated += 1;
        try {
          if (item.fn(at, elapsed) === false) animators.delete(item);
        } catch (error) {
          onError(item.owner, 'animate', error);
        }
      }
    }
    plan();
  }

  return {
    stats,
    get running() { return Boolean(frame || timer); },
    /** 下一帧跑一次；同一个 owner 只留最后一份。 */
    request(owner, job) {
      updates.set(owner, job);
      plan();
    },
    /**
     * 一直动，直到返回的函数被调用、fn 返回 false 或窗口睡下。踩整拍的从下一拍开始。
     * @param from 最早什么时候开始（performance.now 的那个钟），不写就是现在
     */
    animate(owner, fn, { fps = 60, from = 0 } = {}) {
      const gap = 1000 / Math.min(Math.max(fps, 1), 120);
      const grid = onGrid(fps);
      const now = win.performance.now();
      const item = { owner, fn, gap, grid, due: grid ? Math.max(beatAt(now, gap) + 1, Math.ceil((from - 1) / gap)) * gap : Math.max(now, from), last: null };
      animators.add(item);
      plan();
      return () => {
        animators.delete(item);
        plan();
      };
    },
    drop(owner) {
      updates.delete(owner);
      for (const item of [...animators]) if (item.owner === owner) animators.delete(item);
      plan();
    },
    setAwake(value) {
      if (awake === value) return;
      awake = value;
      const now = win.performance.now();
      for (const item of animators) {
        item.last = null;
        item.due = now;
      }
      plan();
    },
    destroy() {
      updates.clear();
      animators.clear();
      awake = false;
      cancel();
    },
  };
}

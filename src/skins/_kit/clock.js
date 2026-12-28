// 场景的钟：几个量慢慢滑到新的位置，外加一个自己走的时间。该多快就多快，没事就停。
// 窗口失焦、动静设为静止时直接到位，只画一张，画面停在哪一帧都是完整的。
import { BEAT_MS } from '../../shared/beat.mjs';
import { mix } from './math.js';

/** 除了出字的快慢，别的都没变：画面不用重摆，浪头、笔锋自己会跟上。 */
export const paceOnly = (before, next) => Boolean(before) && Object.keys(next).every((key) => key === 'flow' || next[key] === before[key]);

/**
 * @param aims  () => ({ think: 1, … }) 每个量现在该是多少
 * @param rest  () => 都到位以后每秒还要画几次，0 就停。用 24 的约数，才和别的画面落在同一帧
 * @param draw  (dt, 第几拍) => 画一张，dt 是秒；不是照拍子来的那几张没有第几拍
 * @param busyFps 正在滑的时候每秒画几次
 */
export function createClock(ctx, { aims, rest, draw, tau = {}, busyFps = 48 }) {
  const now = { ...aims() };
  let stop = null;
  let last = null;     // 上一张是什么时候
  let rate = 0;
  let asleep = false;
  let time = 0;

  function slide(dt) {
    let moving = false;
    for (const [key, to] of Object.entries(aims())) {
      const from = now[key] ?? to;
      const next = mix(from, to, 1 - Math.exp(-dt / (tau[key] ?? 0.22)));
      now[key] = Math.abs(next - to) < 0.004 ? to : next;
      moving ||= now[key] !== to;
    }
    return moving;
  }

  function run(fps) {
    if (fps === rate) return;
    stop?.();
    rate = fps;
    if (!fps) last = null;
    stop = fps ? ctx.animate((at) => {
      const dt = last === null ? 0 : Math.min(at - last, 120) / 1000;
      last = at;
      time += dt;
      const moving = slide(dt);
      draw(dt, Math.round(at / BEAT_MS));
      run(moving ? Math.max(busyFps, rest()) : rest());
    }, { fps }) : null;
  }

  return {
    now,
    get time() { return time; },
    get moving() { return Object.entries(aims()).some(([key, to]) => now[key] !== to); },
    /** 目标变了：醒着就滑过去，睡着就直接到位画一张。返回当场画了没有。 */
    poke({ snap = false } = {}) {
      const once = asleep || snap;
      if (once) { Object.assign(now, aims()); draw(0); }
      if (!asleep) run(Object.entries(aims()).some(([key, to]) => now[key] !== to) ? Math.max(busyFps, rest()) : rest());
      return once;
    },
    sleep(value) {
      asleep = value;
      if (value) { run(0); Object.assign(now, aims()); draw(0); } else this.poke();
    },
  };
}

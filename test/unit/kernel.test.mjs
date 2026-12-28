import assert from 'node:assert/strict';
import test from 'node:test';
import { createStore, same } from '../../src/page/kernel/store.js';
import { createScheduler } from '../../src/page/kernel/scheduler.js';
import { contrast, parseRgb, toRgb } from '../../src/page/kernel/color.js';
import { NEUTRAL, SKIES, checkSeeds, computeTokens, resolveSky, skyAt } from '../../src/page/kernel/sky.js';
import { BEAT_MS } from '../../src/shared/beat.mjs';
import { DONE_FOR_MS, nextMoment } from '../../src/shared/moment.mjs';
import { createClock, paceOnly } from '../../src/skins/_kit/clock.js';
import { createSpeedMeter, estimateTokens, readCache, readContext } from '../../src/shared/meter.mjs';
import plain from '../bench/skins/plain/skin.js';

test('状态仓：内容没变不通知，部件改不动里面的数据', () => {
  const store = createStore({ a: { list: [1, 2] } });
  const heard = [];
  store.watch((keys) => heard.push(keys));
  assert.deepEqual(store.set({ a: { list: [1, 2] } }), []);
  assert.deepEqual(store.set({ a: { list: [1, 3] }, b: 1 }), ['a', 'b']);
  assert.deepEqual(heard, [['a', 'b']]);
  assert.throws(() => store.get('a').list.push(4));
  assert.equal(same({ x: undefined }, {}), false);
});

/** 假的窗口时钟：帧和定时器都由测试推着走。 */
function fakeWindow() {
  let now = 0;
  let id = 0;
  const frames = new Map();
  const timers = new Map();
  return {
    performance: { now: () => now },
    requestAnimationFrame: (fn) => { frames.set(id += 1, fn); return id; },
    cancelAnimationFrame: (key) => frames.delete(key),
    setTimeout: (fn, ms) => { timers.set(id += 1, { fn, at: now + ms }); return id; },
    clearTimeout: (key) => timers.delete(key),
    run(ms, step = 16) {
      let ran = 0;
      for (const end = now + ms; now < end;) {
        now += step;
        for (const [key, timer] of [...timers]) if (timer.at <= now) { timers.delete(key); timer.fn(); }
        for (const [key, fn] of [...frames]) { frames.delete(key); ran += 1; fn(now); }
      }
      return ran;
    },
    idle: () => frames.size === 0 && timers.size === 0,
  };
}

test('调度器：没人要动就完全停，睡下就停，慢动作不会每帧都醒', () => {
  const win = fakeWindow();
  const errors = [];
  const scheduler = createScheduler({ win, onError: (owner, step) => errors.push([owner, step]) });
  assert.equal(win.run(10_000), 0);
  let updates = 0;
  scheduler.request('a', () => { updates += 1; });
  scheduler.request('a', () => { updates += 1; });
  assert.equal(win.run(1000), 1);
  assert.equal(updates, 1);

  let ticks = 0;
  const stop = scheduler.animate('b', () => { ticks += 1; });
  assert.equal(win.run(1000), 0, '没醒着的时候不动');
  scheduler.setAwake(true);
  win.run(1000);
  assert.ok(ticks > 50);
  scheduler.setAwake(false);
  assert.equal(win.run(10_000), 0, '睡下以后 0 帧');
  assert.ok(win.idle());
  scheduler.setAwake(true);
  stop();
  assert.equal(win.run(10_000), 0, '没人要动 0 帧');

  let slow = 0;
  scheduler.animate('c', () => { slow += 1; }, { fps: 10 });
  const frames = win.run(3000);
  assert.ok(slow >= 27 && slow <= 31, `每秒 10 次，3 秒跑了 ${slow}`);
  assert.ok(frames <= slow + 3, `醒了 ${frames} 次`);
  scheduler.drop('c');

  let good = 0;
  scheduler.animate('bad', () => { scheduler.drop('bad'); throw new Error('x'); });
  scheduler.animate('good', () => { good += 1; });
  win.run(500);
  assert.deepEqual(errors, [['bad', 'animate']]);
  assert.ok(good > 20, '一个报错不影响别的');
  scheduler.destroy();
  assert.ok(win.idle());
});

test('整拍：海、雾、伙伴各要各的快慢，还是落在同一帧；给的时间一步一步是匀的', () => {
  for (const hz of [60, 144, 360]) {
    const win = fakeWindow();
    const scheduler = createScheduler({ win, onError: (_owner, step, error) => assert.fail(`${step} ${error}`) });
    scheduler.setAwake(true);
    win.run(123, 1000 / hz); // 半路开始，不从零
    const seen = { sea: [], mist: [], pet: [] };
    const at = new Set();
    const mark = (name) => (now) => { seen[name].push(now); at.add(win.performance.now()); };
    scheduler.animate('sea', mark('sea'), { fps: 24 });
    win.run(31, 1000 / hz);
    scheduler.animate('mist', mark('mist'), { fps: 6 });
    // 伙伴一次约一张，下一张最早什么时候由它自己说
    const next = (from) => scheduler.animate('pet', (now) => { mark('pet')(now); next(now + 1000 / 12); return false; }, { fps: 12, from });
    next(0);
    const frames = win.run(5000, 1000 / hz);
    assert.ok(Math.abs(seen.sea.length - 120) <= 1, `${hz} 赫兹：一秒 24 次，5 秒跑了 ${seen.sea.length}`);
    assert.ok(Math.abs(seen.pet.length - 60) <= 1 && Math.abs(seen.mist.length - 30) <= 1);
    assert.equal(at.size, seen.sea.length, '伙伴和雾都搭海的那一帧，没有多出来的');
    assert.ok(frames <= seen.sea.length + 2, `一共要了 ${frames} 帧`);
    for (const [name, beats] of [['sea', 1], ['pet', 2], ['mist', 4]]) seen[name].slice(1).forEach((now, i) => assert.ok(Math.abs(now - seen[name][i] - beats * BEAT_MS) < 1e-6, `${name} 有一步走了 ${now - seen[name][i]}`));
    scheduler.destroy();
  }
});

test('场景的钟：换快慢时不丢时间；睡着时不走；只有出字快慢变了不用重摆', () => {
  const win = fakeWindow();
  const scheduler = createScheduler({ win, onError: (_owner, step, error) => assert.fail(`${step} ${error}`) });
  scheduler.setAwake(true);
  let rate = 24;
  const beats = [];
  const clock = createClock({ animate: (fn, options) => scheduler.animate('scene', fn, options) }, { aims: () => ({ a: 1 }), rest: () => rate, draw: (_dt, beat) => beats.push(beat) });
  clock.poke();
  win.run(1000, 4);
  rate = 12;
  win.run(1000, 4);
  rate = 24;
  win.run(1000, 4);
  assert.ok(Math.abs(clock.time - 3) < 0.1, `走了 3 秒，它的钟走了 ${clock.time.toFixed(2)}`);
  assert.ok(beats.length > 56 && beats.length < 64, `画了 ${beats.length} 张`);
  assert.ok(beats.every((beat, i) => !i || beat > beats[i - 1]), '一拍最多画一张');
  clock.sleep(true);
  const { time } = clock;
  assert.equal(beats.at(-1), undefined, '睡下时补的那一张不算在拍子里');
  win.run(1000, 4);
  assert.equal(clock.time, time);
  assert.equal(paceOnly({ now: 'write', flow: 0.2 }, { now: 'write', flow: 0.6 }), true);
  assert.equal(paceOnly({ now: 'write', flow: 0.2 }, { now: 'think', flow: 0.2 }), false);
  assert.equal(paceOnly(undefined, { now: 'write', flow: 0.2 }), false);
});

test('天色：四种天色 × 深浅，正文和有意思的颜色都看得清', () => {
  assert.deepEqual(checkSeeds(plain.skies), []);
  assert.deepEqual(checkSeeds({ day: {} }), ['dawn', 'day', 'dusk', 'night']);
  const orcaGround = { dark: parseRgb('rgb(23, 23, 23)'), light: parseRgb('#ffffff') };
  for (const from of SKIES) {
    for (const scheme of ['dark', 'light']) {
      const tokens = computeTokens(plain.skies, { from, to: from, mix: 0, scheme }, { ground: orcaGround[scheme] });
      const on = (name, least, grounds = [parseRgb(tokens.surface), parseRgb(tokens.raised), orcaGround[scheme]]) => {
        for (const ground of grounds) assert.ok(contrast(parseRgb(tokens[name]), ground) >= least, `${from} ${scheme} ${name}`);
      };
      on('ink', 7);
      for (const name of ['ink-2', 'ink-3', 'accent', 'think', 'write', 'wait', 'done', 'fail', 'ok', 'warn', 'full']) on(name, 4.5);
      on('on-accent', 4.5, [parseRgb(tokens.accent)]);
      for (const [name, value] of Object.entries(tokens)) assert.ok(typeof value === 'string' && value && !/NaN|undefined/.test(value), `${name}: ${value}`);
    }
  }
  assert.deepEqual(checkSeeds(NEUTRAL), []);
  const mine = computeTokens(plain.skies, { from: 'day', to: 'day', mix: 0, scheme: 'dark' }, { vars: (sky, tokens) => ({ brass: tokens.ink, 'round-2': '1px' }) });
  assert.deepEqual([mine.brass, mine['round-2']], [mine.ink, '1px'], '皮肤能加变量，也能改已有的');
  assert.throws(() => computeTokens(plain.skies, { from: 'day', to: 'day', mix: 0, scheme: 'dark' }, { vars: () => ({ x: 'red; } body { display: none' }) }), /写得不对/);
  assert.deepEqual(parseRgb('color(srgb 0.0823529 0.0823529 0.0823529)'), [21, 21, 21]);
  assert.equal(parseRgb('color(srgb 0.9 0.9 0.9 / 0.04)'), null, '半透明的不能当底色');
  assert.equal(computeTokens(plain.skies, resolveSky('orca', 'dark', new Date()), { motion: 'still' })['time-calm'], '0ms');
  assert.ok(toRgb({ l: 0.7, c: 0.4, h: 30 }).every((x) => x >= 0 && x <= 255));
});

test('天色跟着钟点慢慢过渡，不会突然跳', () => {
  const at = (h, m) => skyAt(new Date(2026, 0, 1, h, m));
  assert.deepEqual(at(12, 0), { from: 'day', to: 'day', mix: 0 });
  assert.deepEqual(at(2, 0), { from: 'night', to: 'night', mix: 0 });
  assert.equal(at(8, 0).mix, 0.5);
  assert.equal(at(7, 50).to, 'day');
  const place = ({ from, to, mix }) => SKIES.indexOf(from) + mix * (from === to ? 0 : 1);
  let last = place(at(0, 0));
  for (let minute = 1; minute < 1440; minute += 1) {
    const here = place(at(Math.floor(minute / 60), minute % 60));
    const step = Math.abs(here - last);
    assert.ok(Math.min(step, 4 - step) <= 0.05, `${minute} 分跳了 ${step}`);
    last = here;
  }
  assert.deepEqual(resolveSky('orca', 'light', new Date()), { from: 'day', to: 'day', mix: 0, scheme: 'light' });
  assert.equal(resolveSky('dusk', 'dark', new Date()).scheme, 'dark', '深浅永远跟 Orca');
});

test('时刻：一轮从头到尾，和几种意外', () => {
  let now = 1000;
  let moment = { name: 'idle', since: 0, ask: null, tool: null };
  const step = (facts, ms = 100) => { now += ms; moment = nextMoment(moment, { working: false, prompt: null, writing: false, outcome: null, tool: null, ...facts }, now); return moment.name; };
  assert.equal(step({ outcome: 'success' }), 'idle', '打开一个早就做完的对话，不庆祝');
  assert.equal(step({ working: true }), 'think');
  const since = moment.since;
  step({ working: true });
  assert.equal(moment.since, since, '同一个时刻不重新计时');
  assert.equal(step({ working: true, writing: true }), 'write');
  assert.equal(step({ working: true, prompt: 'approval' }), 'wait');
  assert.equal(moment.ask, 'approval');
  assert.equal(step({ working: true }), 'think');
  assert.equal(step({ outcome: 'success' }), 'done');
  assert.equal(step({ outcome: 'success' }), 'done');
  assert.equal(step({ outcome: 'success' }, DONE_FOR_MS), 'idle');
  step({ working: true });
  assert.equal(step({ outcome: 'failure' }), 'fail');
  assert.equal(step({ outcome: 'failure' }, 60_000), 'fail', '出错一直留到下一轮');
  assert.equal(step({ working: true }), 'think');
  assert.equal(step({ outcome: 'cancellation' }), 'idle', '自己按的停止不庆祝');
  step({ working: true });
  assert.equal(step({ settling: true }), 'think', '正在交接，先不下结论');
  assert.equal(step({ outcome: 'unknown' }), 'idle', '没开始成，不算做完');
  step({ working: true });
  assert.equal(step({}), 'done', '不知道结局先当做完');
  assert.equal(step({ outcome: 'failure' }), 'fail', '结局晚到也改得过来');
});

test('速度：只算真在出字的时间，样本太短不报', () => {
  const meter = createSpeedMeter();
  assert.equal(meter.now(0), null);
  for (let i = 0; i <= 20; i += 1) meter.add('一二三四五六七八九十', i * 100);
  const live = meter.now(2000);
  assert.ok(live > 80 && live < 95, `${live}`);
  assert.equal(meter.writing(2500), true);
  assert.equal(meter.writing(3300), false);
  for (let i = 0; i <= 10; i += 1) meter.add('一二三四五六七八九十', 60_000 + i * 100); // 中间去想了一分钟
  assert.ok(meter.average() > 80 && meter.average() < 100, `${meter.average()}`);
  assert.ok(estimateTokens('hello world') < estimateTokens('你好世界你好世界'));
});

test('上下文和缓存：读得到才报，读不到说不知道', () => {
  const usage = { inputTokens: 2000, cacheCreationInputTokens: 0, cacheReadInputTokens: 18000, outputTokens: 5 };
  const facts = { used: { kind: 'estimate', usage }, window: { tokens: 200000 } };
  assert.deepEqual(readContext(facts), { used: 20000, size: 200000, percent: 10, estimated: true });
  assert.deepEqual(readCache(facts), { percent: 90, read: 18000, total: 20000 });
  assert.equal(readCache({ used: { kind: 'estimate', usage: { ...usage, cacheReadInputTokens: 0 } } }), null, '没有缓存数字，不说 0%');
  assert.equal(readContext({ used: { kind: 'unknown' } }), null);
  assert.equal(readContext(undefined), null);
  assert.equal(readContext({ used: { kind: 'report', usedTokens: 5, windowTokens: 10, percentage: 104.6 } }).percent, 105);
});

// 一个会话的数据流：给它喂假的会话事件，时间由测试推着走，看报出来的速率。
import assert from 'node:assert/strict';
import test from 'node:test';
import { createFeed } from '../../src/page/adapter/feed.js';

test('速率：在写时有现在的数；写到一半停下、写完，都只剩平均值；一个字没写就什么都没有', async () => {
  let clock = 1000;
  const timers = new Map();
  const win = {
    performance: { now: () => clock },
    setTimeout: (run, ms) => { const id = Symbol('t'); timers.set(id, { run, at: clock + ms }); return id; }, clearTimeout: (id) => timers.delete(id),
  };
  const pass = (ms) => {
    clock += ms;
    for (const [id, timer] of [...timers]) if (timer.at <= clock) { timers.delete(id); timer.run(); }
  };
  let tell;
  const host = { id: 'local', call: async () => ({}), subscribe: async (_method, _params, hear) => { tell = hear; return () => {}; } };
  let state = { speed: null };
  const feed = createFeed({ win, orca: { hosts: async () => [host] }, sessionId: 's', agent: () => null, onChange: (patch) => { state = { ...state, ...patch }; } });
  feed.wake();
  while (!tell) await new Promise((resolve) => setImmediate(resolve));

  let length = 0;
  const turn = (name) => ({ turn: { kind: 'turn', turnId: 't1', state: name, outcome: name === 'completed' ? 'success' : undefined } });
  const write = (times) => {
    for (let i = 0; i < times; i += 1) {
      const text = '这是一小段输出。';
      tell({ type: 'batch', latestTurn: turn('running'), batch: { items: [{ itemId: 'a', body: { kind: 'message', role: 'assistant' }, textAppend: { from: length, text } }] } });
      length += text.length;
      pass(100);
    }
  };
  tell({ type: 'batch', latestTurn: turn('running'), batch: { items: [] } });
  pass(3000);
  assert.equal(state.speed, null, '还在想，没有数');
  write(20);
  assert.ok(state.writing && state.speed.now > 40, JSON.stringify(state.speed));
  pass(1300); // 停笔去查东西，这一轮还没完
  assert.deepEqual([state.running, state.writing, state.speed.now], [true, false, null]);
  assert.ok(state.speed.average > 40, '额度面板里照旧有这一轮的平均');
  write(20);
  assert.ok(state.speed.now > 40, '接着写又有了');
  tell({ type: 'batch', latestTurn: turn('completed'), batch: { items: [] } });
  assert.deepEqual([state.running, state.writing, state.speed.now], [false, false, null]);
  assert.ok(state.speed.average > 40);
  feed.rest();
  pass(200); // “本机先答”那一下的等待是一次性的，让它走完
  assert.equal(timers.size, 0);
});

test('强度：现在是哪档、有几档、知不知道有几档，各报各的；再问一次就换成新的', async () => {
  const pro = { id: 'pro', label: 'Pro', efforts: [{ value: 'medium', label: 'Medium' }, { value: 'deep', label: 'Deep Dive' }] };
  const fresh = { id: 'opus', label: 'Opus', efforts: [], effortsKnown: false };
  const flat = { id: 'flash', label: 'Flash', efforts: [] };
  let result; let catalog = [];
  const host = { id: 'local', call: async (method) => (method === 'agentSession.options' ? result : method === 'agentSession.modelCatalog' ? { models: catalog } : {}), subscribe: async () => () => {} };
  let options = null;
  const win = { performance, setTimeout, clearTimeout };
  const feed = createFeed({ win, orca: { hosts: async () => [host] }, sessionId: 's', agent: () => 'gemini', onChange: (patch) => { options = patch.options ?? options; } });
  feed.wake();
  while (!feed.host) await new Promise((resolve) => setImmediate(resolve));
  const read = async (next, listed = []) => { result = next; catalog = listed; await feed.refreshOptions(); const { effort, effortLabel, efforts, effortsKnown } = options; return [effort, effortLabel, efforts.length, effortsKnown]; };
  // 都是 Orca 1.4.322 真会给的样子
  assert.deepEqual(await read({ current: { model: 'pro', effort: 'medium' }, models: [pro, fresh, flat] }), ['medium', 'Medium', 2, true]);
  assert.deepEqual(await read({ current: { model: 'opus', effort: 'medium' }, models: [pro, fresh, flat] }), ['medium', 'Medium', 0, false], '在写时换到没去过的：不知道几档，叫法借别的模型的');
  assert.deepEqual(await read({ current: { model: 'opus', effort: 'odd' }, models: [pro, fresh] }), ['odd', 'odd', 0, false], '谁都没列过的用原话');
  assert.deepEqual(await read({ current: { model: 'opus', effort: 'deep' }, models: [pro, { ...fresh, efforts: pro.efforts, effortsKnown: undefined }] }), ['deep', 'Deep Dive', 2, true], '说过一句以后');
  assert.deepEqual(await read({ current: { model: 'flash' }, models: [pro, fresh, flat] }), [null, null, 0, true], '真没有强度');
  assert.deepEqual(await read({ current: { model: 'opus' }, models: [], modelsKnown: false }, [pro, fresh, flat]), [null, null, 0, false], '按停以后：模型表要另外问');
  assert.deepEqual(await read({ current: { model: 'pro' }, models: [], modelsKnown: false }, [pro, fresh, flat]), [null, null, 2, true]);
  assert.deepEqual(await read({ current: {}, models: [], modelsKnown: false }), [null, null, 0, false], '一句都没说过');
  feed.rest();
});

test('强度选好马上写上；选之前问出去的那份回来晚了，不能盖掉', async () => {
  const pro = { id: 'pro', label: 'Pro', efforts: [{ value: 'low', label: 'Low' }, { value: 'high', label: 'High' }] };
  const waiting = [];
  const host = { id: 'local', call: (method) => (method === 'agentSession.options' ? new Promise((resolve) => { waiting.push((effort) => resolve({ current: { model: 'pro', effort }, models: [pro] })); }) : Promise.resolve({})), subscribe: async () => () => {} };
  let options = null;
  const feed = createFeed({ win: { performance, setTimeout, clearTimeout }, orca: { hosts: async () => [host] }, sessionId: 's', agent: () => null, onChange: (patch) => { options = patch.options ?? options; } });
  const settle = () => new Promise((resolve) => { setTimeout(resolve, 5); });
  feed.wake();
  await settle();
  waiting[0]('low');
  await settle();
  assert.equal(options.effort, 'low');
  feed.refreshOptions(); // 选之前问的
  feed.picked('high');
  assert.deepEqual([options.effort, options.effortLabel], ['high', 'High'], '不等下一次问');
  feed.refreshOptions(); // 选之后问的
  waiting[1]('low');
  await settle();
  assert.equal(options.effort, 'high', '旧的那份不算');
  waiting[2]('high');
  await settle();
  assert.equal(options.effort, 'high');
  feed.picked('没有这一档');
  assert.equal(options.effort, 'high');
  feed.rest();
});

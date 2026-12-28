// 盯着对话的那一层：搭一个假对话，看切走再切回来时，报的时刻对不对；隔着慢线时，读数多久才有。
import assert from 'node:assert/strict';
import test from 'node:test';
import { ANCHORS, checkAnchors } from '../../src/page/adapter/anchors.js';
import { watchChats } from '../../src/page/adapter/chats.js';

const settle = async () => { for (let i = 0; i < 5; i += 1) await new Promise((done) => setImmediate(done)); };

/** 只够这一层用的假元素：属性、样式、大小，别的都没有。 */
function element(attrs = {}, box = { left: 0, top: 0, width: 600, height: 500 }) {
  const given = new Map(Object.entries(attrs));
  return {
    nodeType: 1, isConnected: true, parentElement: null, shown: true, parts: {},
    style: { setProperty() {}, removeProperty() {} },
    append(...kids) { for (const kid of kids) kid.parentElement = this; },
    remove() {},
    closest: () => null,
    querySelector(css) { return this.parts[css] ?? null; },
    querySelectorAll: () => [],
    getAttribute: (name) => given.get(name) ?? null,
    hasAttribute: (name) => given.has(name),
    setAttribute: (name, value) => given.set(name, String(value)),
    removeAttribute: (name) => given.delete(name),
    getClientRects() { return this.shown ? [box] : []; },
    getBoundingClientRect() { return this.shown ? box : { left: 0, top: 0, width: 0, height: 0 }; },
  };
}

function page() {
  let clock = 1000;
  const timers = new Map();
  const root = element({ [ANCHORS.working.attr]: 'true' });
  root.parts[ANCHORS.scope.css] = element({ 'data-native-chat-composer-scope': 'agent-session:s' });
  class Watcher { observe() {} disconnect() {} }
  const win = {
    innerWidth: 1000, innerHeight: 700, performance: { now: () => clock },
    document: { body: element(), createElement: () => element(), querySelectorAll: (css) => (css === ANCHORS.root.css ? [root] : []) },
    setTimeout: (run, ms) => { const id = Symbol('t'); timers.set(id, { run, at: clock + ms }); return id; }, clearTimeout: (id) => timers.delete(id),
    queueMicrotask, MutationObserver: Watcher, ResizeObserver: Watcher, addEventListener() {}, removeEventListener() {},
  };
  const heard = [];
  const host = { id: 'local', call: async () => ({}), subscribe: async (_method, _params, hear) => { heard.push(hear); return () => {}; } };
  const watcher = watchChats({ win, orca: { hosts: async () => [host] }, blind: () => false, onScan() {}, onPlaces() {}, onChange() {}, onMove() {}, onState() {}, onTrouble: assert.fail });
  watcher.start();
  let length = 0;
  return {
    stop: watcher.stop,
    get: (name) => watcher.all()[0].store.get(name),
    pass(ms) { clock += ms; for (const [id, timer] of [...timers]) if (timer.at <= clock) { timers.delete(id); timer.run(); } },
    /** 切到别的标签，或者切回来。 */
    async show(yes) { root.shown = yes; watcher.look(); this.pass(200); await settle(); },
    tell(text = '') {
      const items = text ? [{ itemId: 'a', body: { kind: 'message', role: 'assistant' }, textAppend: { from: length, text } }] : [];
      length += text.length;
      heard.at(-1)({ type: 'batch', latestTurn: { turn: { kind: 'turn', turnId: 't1', state: 'running' } }, batch: { items } });
    },
    get feeds() { return heard.length; },
  };
}

test('写字时切走，它停笔去想了再切回来：显示在想，不是一直在写', async () => {
  const chat = page();
  await settle();
  chat.tell();
  assert.equal(chat.get('moment').name, 'think');
  for (let i = 0; i < 20; i += 1) { chat.tell('这是一小段输出。'); chat.pass(100); }
  assert.equal(chat.get('moment').name, 'write');
  assert.ok(chat.get('speed').now > 0);

  await chat.show(false);
  assert.equal(chat.get('speed').now, null);
  chat.pass(5000);
  await chat.show(true);
  assert.equal(chat.feeds, 1, '刚切走的还在听，不用重接');
  assert.equal(chat.get('moment').name, 'think');
  chat.pass(5000);
  assert.equal(chat.get('moment').name, 'think');
  chat.tell('接着写。');
  assert.equal(chat.get('moment').name, 'write', '真又写起来，照样认得出');
  chat.stop();
});

// ── 远端主机：问一句要零点几秒 ───────────────────────────────

const RTT = 280;
const pro = { id: 'pro', label: 'Pro', efforts: [{ value: 'high', label: 'High' }] };
const usage = (usedTokens, capturedAt = 1) => ({ used: { kind: 'report', usedTokens, windowTokens: 100, percentage: usedTokens, capturedAt } });
const turn = (state, id = 't1', more = {}) => ({ turn: { kind: 'turn', turnId: id, state, ...(state === 'completed' ? { outcome: 'success' } : {}), ...more } });

/**
 * 一台隔着慢线的主机，和 Orca 一样：问一句一个来回；开一条流四个来回才订上，第五个来回来第一条。
 * lacks 是它没有的接口，knows 是它认得的会话。
 */
function slowPage({ lacks = [], knows = ['a', 'b'], turns = {}, extra = [], rtt = RTT } = {}) {
  let clock = 1000;
  const timers = new Map();
  const win = {
    innerWidth: 1000, innerHeight: 700, performance: { now: () => clock },
    setTimeout: (run, ms = 0) => { const id = Symbol('t'); timers.set(id, { run, at: clock + ms }); return id; }, clearTimeout: (id) => timers.delete(id),
    queueMicrotask, addEventListener() {}, removeEventListener() {},
  };
  class Watcher { observe() {} disconnect() {} }
  Object.assign(win, { MutationObserver: Watcher, ResizeObserver: Watcher });
  const root = element({ [ANCHORS.working.attr]: 'false' });
  const scope = element();
  root.parts[ANCHORS.scope.css] = scope;
  Object.assign(win, { document: { body: element(), hasFocus: () => true, createElement: () => element(), querySelectorAll: (css) => (css === ANCHORS.root.css ? [root] : []) } });

  const page = { asked: [], streams: [], up: true, seen: [], sequence: 7 };
  const after = (ms, act) => new Promise((resolve, reject) => { win.setTimeout(() => { try { resolve(act()); } catch (error) { reject(error); } }, ms); });
  const reach = (name, method) => {
    if (!page.up) throw new Error('断着');
    if (lacks.includes(method)) throw new Error('method_not_found');
    if (name !== 'far') throw new Error('agent_session_identity_required');
  };
  const machine = (name, trip) => ({
    id: name,
    call(method, params) {
      page.asked.push([Math.round(clock - page.zero), name, method.split('.')[1]]);
      return after(trip, () => {
        reach(name, method);
        if (!knows.includes(params.sessionId)) throw new Error('agent_session_identity_required');
        if (method === 'agentSession.options') return { current: { model: 'pro', effort: 'high' }, models: [pro], contextUsage: { current: usage(params.sessionId === 'a' ? 30 : 60) } };
        return { page: { fence: 3, latestTurn: turns[params.sessionId] ?? null, liveCursor: { epoch: 'e', sequence: page.sequence } } };
      });
    },
    async subscribe(method, params, hear, end) {
      page.asked.push([Math.round(clock - page.zero), name, 'subscribe']);
      const stream = { id: params.sessionId, cursor: params.cursor ?? null, open: true, hear: (event) => { if (stream.open) hear(event); }, end: (why) => { if (stream.open) { stream.open = false; end(why); } } };
      await after(trip * 4, () => reach(name, method));
      page.streams.push(stream);
      after(trip, () => { if (page.up) stream.hear({ type: 'batch', batch: { items: page.missed ?? [], cursor: { epoch: 'e', sequence: page.sequence } }, latestTurn: turns[params.sessionId] }); });
      return () => { stream.open = false; };
    },
  });
  const hostsHeard = new Set();
  const list = [machine('local', 2), ...extra.map((name) => machine(name, rtt)), machine('far', rtt)];
  const orca = {
    hosts: async () => (page.up ? list : list.slice(0, 1)),
    onHost(fn) { hostsHeard.add(fn); return () => hostsHeard.delete(fn); },
  };
  const watcher = watchChats({ win, orca, blind: () => false, onScan() {}, onPlaces() {}, onMove() {}, onState() {}, onTrouble: assert.fail,
    onChange: (chat, keys) => { page.seen.push([Math.round(clock - page.zero), Object.fromEntries(keys.map((key) => [key, chat.store.get(key)]))]); } });
  return Object.assign(page, {
    zero: clock, orca, root, listeners: () => hostsHeard.size,
    get: (name) => watcher.all()[0].store.get(name),
    chat: () => watcher.all()[0],
    live: () => page.streams.filter((stream) => stream.open),
    /** 走这么多毫秒，路上到点的事一件件做。 */
    async pass(ms) {
      for (const end = clock + ms; ;) {
        await settle();
        const next = [...timers].filter(([, timer]) => timer.at <= end).sort((a, b) => a[1].at - b[1].at)[0];
        if (!next) { clock = end; await settle(); return; }
        timers.delete(next[0]);
        clock = Math.max(clock, next[1].at);
        next[1].run();
      }
    },
    /** 切到这个对话，从这一刻开始计时。 */
    async go(id) { page.zero = clock; page.seen.length = 0; page.asked.length = 0; scope.setAttribute('data-native-chat-composer-scope', `agent-session:${id}`); if (page.started) watcher.look(); else { page.started = true; watcher.start(); } await page.pass(0); },
    /** 从切过去算起，这一样什么时候有的。 */
    when: (key, test = Boolean) => page.seen.find(([, patch]) => key in patch && test(patch[key]))?.[0] ?? null,
    hosts(up) { page.up = up; if (!up) for (const stream of page.live()) stream.end('closed'); for (const fn of [...hostsHeard]) fn('far', up); },
    stop: watcher.stop, look: watcher.look, timers,
  });
}

test('第一次打开远端的对话：模型、强度、上下文一个来回就有；几台主机一起问；数据流只排在“写到哪了”后面', async () => {
  const page = slowPage({ extra: ['other'], turns: { a: turn('running') } });
  await page.go('a');
  await page.pass(4000);
  assert.ok(page.when('options') <= RTT + 150, `模型 ${page.when('options')}`);
  assert.ok(page.when('context') <= RTT + 150, `上下文 ${page.when('context')}`);
  const first = (name, method) => page.asked.find(([, who, what]) => who === name && what === method)?.[0];
  assert.equal(first('far', 'options'), first('other', 'options'), '几台一起问');
  assert.ok(first('far', 'subscribe') <= RTT + 150, `订阅从 ${first('far', 'subscribe')} 毫秒开始`);
  assert.equal(page.chat().feedState, 'live');
  assert.equal(page.get('chat').host, 'far');
  page.stop();
});

test('切回看过的对话：读数当场就有，一下都不空；流还在听，不用重接', async () => {
  const page = slowPage({ turns: { a: turn('completed'), b: turn('completed') } });
  await page.go('a');
  await page.pass(4000);
  await page.go('b');
  await page.pass(4000);
  assert.equal(page.get('context').percent, 60);
  await page.go('a');
  await page.pass(200); // 页面最多攒 0.12 秒看一眼，这之后就该在了
  assert.deepEqual([page.get('chat').id, page.get('context')?.percent, page.get('options')?.model.label, page.get('options')?.effort], ['a', 30, 'Pro', 'high']);
  assert.equal(page.chat().feedState, 'live', '不用重接');
  await page.pass(4000);
  for (const name of ['context', 'options']) assert.ok(!page.seen.some(([, patch]) => name in patch && !patch[name]), `${name} 空过一下`);
  assert.equal(page.get('context').percent, 30, '还是它自己的');
  page.stop();
});

test('切走以后它还在写：切回来马上显示在写，不等重接', async () => {
  const page = slowPage({ turns: { a: turn('running') } });
  page.root.setAttribute(ANCHORS.working.attr, 'true');
  await page.go('a');
  await page.pass(4000);
  const [stream] = page.streams;
  let length = 0;
  const write = async (times) => { for (let i = 0; i < times; i += 1) { const text = '这是一小段输出。'; stream.hear({ type: 'batch', latestTurn: turn('running'), batch: { items: [{ itemId: 'x', body: { kind: 'message', role: 'assistant' }, textAppend: { from: length, text } }] } }); length += text.length; await page.pass(100); } };
  await write(10);
  assert.equal(page.get('moment').name, 'write');
  page.root.setAttribute(ANCHORS.working.attr, 'false');
  await page.go('b');
  await write(20);
  assert.notEqual(page.get('moment').name, 'write', '那边在写，别写到这边来');
  page.root.setAttribute(ANCHORS.working.attr, 'true');
  await page.go('a');
  await write(2);
  assert.equal(page.get('moment').name, 'write');
  assert.ok(page.get('speed').now > 0);
  page.stop();
});

test('看过很多个：只留最近四个接着听，过十分钟都放掉；读数都还记着', async () => {
  const ids = ['a', 'b', 'c', 'd', 'e', 'f', 'g'];
  const page = slowPage({ knows: ids });
  for (const id of ids) { await page.go(id); await page.pass(3000); }
  assert.deepEqual(page.live().map((stream) => stream.id).sort(), ['c', 'd', 'e', 'f', 'g']);
  assert.equal(page.listeners(), 1, '听主机断没断，全池只挂一个');
  assert.equal(page.timers.size, 0, '闲着时一个定时器都不留');
  await page.pass(11 * 60_000);
  page.look();
  await page.pass(200);
  assert.deepEqual(page.live().map((stream) => stream.id), ['g'], '眼前这个一直听');
  await page.go('a');
  await page.pass(200);
  assert.equal(page.get('context').percent, 30, '不听了，读数还在');
  await page.pass(3000);
  assert.equal(page.chat().feedState, 'live');
  page.stop();
  await page.pass(1000);
  assert.equal(page.live().length, 0);
});

test('断线：说清读数是断线前的；主机一回来就接，从听到的地方接着，补发的字不算正在写', async () => {
  const page = slowPage({ turns: { a: turn('running') } });
  page.root.setAttribute(ANCHORS.working.attr, 'true');
  await page.go('a');
  await page.pass(4000);
  assert.equal(page.get('link'), 'live');
  page.hosts(false);
  await page.pass(0);
  assert.equal(page.get('link'), 'lost');
  assert.equal(page.get('context').percent, 30, '数还在，部件会写明是断线前的');
  await page.pass(10_000);
  assert.equal(page.get('link'), 'lost', '断着的时候别来回闪');
  page.sequence = 9;
  page.missed = [{ itemId: 'x', body: { kind: 'message', role: 'assistant', blocks: [{ type: 'text', text: '断线时写的一大段。'.repeat(50) }] } }];
  page.zero += 0;
  const back = page.seen.length;
  page.hosts(true);
  await page.pass(RTT * 5 + 200);
  assert.equal(page.get('link'), 'live', '和订阅本身一样快，不等下一次重试');
  assert.deepEqual(page.live().at(-1).cursor, { epoch: 'e', sequence: 7 }, '从断线前听到的地方接');
  assert.ok(!page.seen.slice(back).some(([, patch]) => patch.moment?.name === 'write'), '补发的不算正在写');
  page.stop();
});

test('断着的时候切走，过很久才连回来：先问写到哪了再接，不拿老位置去要一大段历史', async () => {
  const page = slowPage({ turns: { a: turn('completed') } });
  await page.go('a');
  await page.pass(4000);
  page.hosts(false);
  await page.pass(5 * 60_000);
  await page.go('b');
  await page.pass(11 * 60_000);
  page.sequence = 900;
  page.hosts(true);
  await page.go('a');
  await page.pass(4000);
  assert.equal(page.get('link'), 'live');
  assert.equal(page.live().find((stream) => stream.id === 'a').cursor.sequence, 900);
  page.stop();
});

test('服务端旧，少一个接口就只少那一样', async () => {
  const open = async (lacks) => { const page = slowPage({ lacks: [lacks], turns: { a: turn('completed', 't1', { contextUsage: usage(30) }) } }); await page.go('a'); await page.pass(40_000); return page; };
  const noOptions = await open('agentSession.options');
  assert.equal(noOptions.chat().feedState, 'live');
  assert.equal(noOptions.get('context').percent, 30, '上下文在另一句里也有');
  const noHistory = await open('agentSession.history');
  assert.deepEqual([noHistory.chat().feedState, noHistory.get('options').model.label, noHistory.live().at(-1).cursor], ['live', 'Pro', null]);
  const noStream = await open('agentSession.subscribe');
  assert.deepEqual([noStream.get('options').model.label, noStream.get('context').percent, noStream.get('link')], ['Pro', 30, 'none'], '不是断线，别说成断线');
  assert.equal(noStream.asked.filter(([, , what]) => what === 'subscribe').length, 1, '没有就是没有，不一遍遍试');
  for (const page of [noOptions, noHistory, noStream]) page.stop();
});

test('自检那一行：接上了写用了多久，没接上写卡在哪一句', async () => {
  const page = slowPage({ turns: { a: turn('completed') } });
  const row = () => checkAnchors({ document: { querySelectorAll: () => [] }, api: {} }, [page.chat()]).find((item) => item.id === 'stream');
  await page.go('a');
  await page.pass(1000);
  assert.deepEqual([row().ok, row().pending], [false, true]);
  assert.match(row().note, /远端主机，接数据流（agentSession\.subscribe）/);
  await page.pass(3000);
  assert.deepEqual([row().ok, row().pending], [true, false]);
  assert.match(row().note, /^远端主机，1\.\d 秒接上$/);
  page.stop();
  const lost = slowPage({ knows: [] });
  await lost.go('a');
  await lost.pass(3000);
  const stuck = checkAnchors({ document: { querySelectorAll: () => [] }, api: {} }, [lost.chat()]).find((item) => item.id === 'stream');
  assert.deepEqual([stuck.ok, stuck.pending], [false, true]);
  assert.match(stuck.note, /认是哪台主机的.*没有主机认得这个会话/);
  lost.stop();
});

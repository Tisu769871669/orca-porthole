// 一个会话的数据流：订阅 Orca 自己的会话事件，算出“在不在出字、速度、上下文、缓存、模型”。
// 只读，不留对话文字：一段字进来，数完就丢。
//
// 远端主机问一句要零点几秒，所以能一起问的不排队。订阅最慢：Orca 给每条流单开一条连接，
// 接通、握手、认人要四个来回，第一条数据是第五个。这几步省不掉，能省的是别再让它排在后面：
//   1. 能选什么（options）、写到哪了（history）一起问，各一个来回，读数先出来
//   2. 上次听到哪还记着、又不久，就不等 history，直接从那里接着听
import { createSpeedMeter, readCache, readContext } from '../../shared/meter.mjs';

const RETRY_MS = [300, 1000, 2000, 5000, 15_000, 30_000];
// 本机几毫秒就答得出，先等它这么久，再去问远端
const LOCAL_FIRST_MS = 100;
// 上次听到哪，过了这么久就不直接接了：落下太多时，服务端会把一大段历史整个发来
const RESUME_MS = 60_000;
// 订上以后一条都没来，过这么久也算接上
const QUIET_MS = 3000;
// 刚接上的这一小会儿，来的是补发的，不算正在写
const SETTLE_IN_MS = 500;

// 服务端旧到没有这个接口：只少了流，别的照旧，不是断线
const NO_STREAM = /method_not_found|unknown method/i;

const STEPS = { hosts: '认是哪台主机的（agentSession.options）', tail: '问写到哪了（agentSession.history）', stream: '接数据流（agentSession.subscribe）', first: '等第一条数据（agentSession.subscribe）' };

const textOf = (body) => (body.blocks ?? []).map((block) => (block.type === 'text' ? block.text ?? '' : '')).join('');

const levelsOf = (model) => [...(model?.efforts ?? []), ...(model?.chatEfforts ?? [])];

function readOptions(result, catalog = null) {
  const current = result?.current ?? {};
  const listed = result?.models?.length ? result.models : catalog ?? [];
  const models = listed.filter((model) => model.id);
  const model = models.find((item) => item.id === current.model);
  const levels = levelsOf(model);
  const effort = current.effort ?? (levels.length ? model.defaultEffort : null) ?? null;
  return {
    model: current.model ? { id: current.model, label: model?.label ?? current.model } : null,
    // hint 是 Orca 给的说明，没有就是 null，不替它编。
    models: models.slice(0, 200).map(({ id, label, description }) => ({ id, label: label ?? id, hint: typeof description === 'string' && description ? description.slice(0, 160) : null })),
    effort,
    // 它还在写时换到没去过的模型，Orca 先记着，下一句才真换；这之前说得出是哪档，说不出有几档。
    // 叫法和它的按钮一样取：别的模型有同一档就借来，都没有用原话。
    effortLabel: [...levels, ...listed.flatMap(levelsOf)].find(({ value }) => value === effort)?.label ?? effort,
    // 有几档就给几档，部件不要假设一共几档。空的有两种：effortsKnown 为 true 是真没有，false 是 Orca 还不知道。
    efforts: levels.map(({ value, label }) => ({ value, label: label ?? value })),
    effortsKnown: Boolean(model) && model.effortsKnown !== false,
  };
}

/**
 * 醒着（wake）才听，歇着（rest）不听但什么都记得，再醒来接着上次的。
 * now() 是现在知道的全部：{ link, host, options, context, cache, speed, running, writing, outcome, endedAt }，还不知道的没有这一项。
 * link：'opening' 在接，读数是上次的，正在核 · 'live' 接上了 · 'lost' 断了，读数是断线前的 · 'none' 服务端没有会话流 · 'rest' 歇着
 */
export function createFeed({ win, orca, sessionId, agent, onChange }) {
  const meter = createSpeedMeter();
  // 还在长的回复 → 已经数过的字数
  const lengths = new Map();
  let state = { link: 'rest' };
  let awake = false;
  // 第几回接。断了重来以后，上一回迟到的回话不算
  let round = 0;
  let host = null;
  let fence = null;
  let cursor = null;    // 听到哪了
  let cursorAt = 0;     // 那是什么时候
  let release = null;
  let retry = 0;
  let timer = 0;
  let quietTimer = 0;
  let pauseTimer = 0;
  let speedTimer = 0;
  let turnId = null;
  let facts = {};
  let lastSpeed = null;
  let sentAt = 0;
  // 这一回第一条数据是什么时候来的
  let heardAt = null;
  let optionsAt = -Infinity;
  // 问过几次模型表，和写上去的是第几次：先问的后到，不能盖掉新的
  let asked = 0;
  let shown = 0;
  let step = 'hosts';
  let began = 0;
  let took = null;
  let why = '';

  const now = () => win.performance.now();
  function patch(value) {
    if (value.running === false && state.running !== false) value = { ...value, endedAt: Date.now() };
    state = { ...state, ...value };
    onChange(value);
  }

  function takeFacts(next, clean = false) {
    if (clean) facts = {};
    if (!next && !clean) return;
    // 上下文、缓存各取最新的一条；压缩或清空以后会来一条 unknown，把旧数字抹掉。
    for (const key of ['used', 'window']) {
      if (next?.[key] && (!facts[key] || next[key].capturedAt >= facts[key].capturedAt)) facts = { ...facts, [key]: next[key] };
    }
    const cache = readCache(facts);
    patch({ context: readContext(facts), ...(cache || clean || facts.used?.kind === 'unknown' ? { cache } : {}) });
  }

  function sendSpeed() {
    speedTimer = 0;
    sentAt = now();
    const live = meter.now(sentAt);
    if (live !== null) patch({ speed: { now: live, average: lastSpeed, estimated: true } });
  }

  /** 停笔以后的速率：现在的没有了，只剩这一轮（还没量到就是上一轮）的平均。 */
  function rested() {
    const average = meter.average() ?? lastSpeed;
    return average === null ? null : { now: null, average, estimated: true };
  }

  function hush() {
    win.clearTimeout(pauseTimer);
    win.clearTimeout(speedTimer);
    speedTimer = 0;
    if (state.writing || state.speed?.now) patch({ writing: false, speed: rested() });
  }

  function heard(text) {
    meter.add(text, now());
    patch({ writing: true });
    // 速度一秒最多报两次，够看又不闹。
    if (!speedTimer) speedTimer = win.setTimeout(sendSpeed, Math.max(0, sentAt + 500 - now()));
    win.clearTimeout(pauseTimer);
    pauseTimer = win.setTimeout(() => patch({ writing: false, speed: rested() }), meter.idleIn(now()) ?? 0);
  }

  /** @param opening 刚接时问来的那一条：模型表同时在问，不用再问一遍 */
  function takeTurn(turn, opening = false) {
    if (!turn) return;
    if (turn.turnId !== turnId) {
      turnId = turn.turnId;
      meter.reset();
      lengths.clear();
      // 第一句发出去以后，会话才报自己的模型表；之后每一轮也对一次，和 Orca 显示的保持一致。
      if (turn.state === 'running' && !opening) refreshOptions().catch(() => {});
    }
    takeFacts(turn.contextUsage);
    const running = turn.state === 'running';
    if (!running) {
      win.clearTimeout(pauseTimer);
      win.clearTimeout(speedTimer);
      speedTimer = 0;
      lastSpeed = meter.average() ?? lastSpeed;
      patch({ writing: false, speed: rested() });
      meter.reset();
    }
    patch({ running, outcome: running ? null : turn.outcome ?? (turn.state === 'completed' ? 'success' : 'interruption') });
  }

  function takeItems(items, live) {
    // 刚接上时会把还在写的那段整个补发一遍，只记下写到哪了，不当成刚写的。
    const settled = heardAt !== null && now() - heardAt >= SETTLE_IN_MS;
    for (const item of items ?? []) {
      const { body } = item;
      if (body?.kind === 'turn') takeTurn(body);
      if (body?.kind !== 'message' || body.role !== 'assistant') continue;
      if (item.textAppend) {
        lengths.set(item.itemId, item.textAppend.from + item.textAppend.text.length);
        if (live && item.textAppend.text) heard(item.textAppend.text);
        continue;
      }
      const text = textOf(body);
      const seen = lengths.get(item.itemId) ?? 0;
      lengths.set(item.itemId, text.length);
      if (live && settled && text.length > seen) heard(text.slice(seen));
    }
    if (lengths.size > 64) for (const key of [...lengths.keys()].slice(0, lengths.size - 32)) lengths.delete(key);
  }

  function reached(at) {
    if (!Number.isInteger(at?.sequence)) return;
    cursor = at;
    cursorAt = now();
  }

  function arrived() {
    win.clearTimeout(quietTimer);
    if (heardAt !== null) return;
    heardAt = now();
    took = heardAt - began;
    retry = 0;
    patch({ link: 'live' });
  }

  function takeEvent(event) {
    if (event.type === 'end') return again('服务端收了这条流');
    // 补的是没听到的那一段，不算正在写
    const catching = heardAt === null || event.hasNewer === true;
    if (Number.isInteger(event.fence)) fence = event.fence;
    if (event.type === 'snapshot' || event.type === 'reset') {
      if (event.type === 'reset') takeFacts(event.page?.latestTurn?.turn?.contextUsage, true);
      takeItems(event.page?.items, false);
      takeTurn(event.page?.latestTurn?.turn);
      reached(event.page?.liveCursor ?? event.page?.window?.newest);
    } else if (event.type === 'batch') {
      const running = event.latestTurn?.turn?.state === 'running' || event.working === true;
      if (event.latestTurn?.turn) takeTurn(event.latestTurn.turn);
      takeItems(event.batch?.items, running && !catching);
      reached(event.batch?.cursor);
    }
    takeFacts(event.contextUsage);
    if (event.hasNewer !== true) arrived();
    return undefined;
  }

  /** 能选什么、写到哪了，两句一起问。答得出一句，就是认得这个会话。 */
  function ask(candidate) {
    const options = candidate.call('agentSession.options', { sessionId });
    const tail = candidate.call('agentSession.history', { sessionId, direction: 'tail', limit: 1 });
    const known = Promise.any([options, tail]).then(() => ({ candidate, options, tail }));
    for (const reply of [options, tail, known]) reply.catch(() => {});
    return known;
  }

  /** 会话在本机还是在哪台远端主机上，页面没写，问一圈，谁认得就是谁的。本机答得快，先等它一下；几台远端一起问。 */
  async function locate() {
    const [local, ...others] = await orca.hosts();
    if (host && host.id !== local.id) {
      const same = others.find((item) => item.id === host.id);
      if (!same) throw new Error('那台主机没连着');
      const reply = await ask(same).catch(() => null);
      if (reply) return reply;
    }
    const near = ask(local);
    const early = await Promise.race([near.catch(() => null), new Promise((resolve) => { win.setTimeout(resolve, LOCAL_FIRST_MS); })]);
    if (early) return early;
    return Promise.any([near, ...others.map(ask)]).catch(() => { throw new Error('没有主机认得这个会话'); });
  }

  /** 模型表。还没说第一句的对话里是空的，这时照 Orca 的菜单那样，去问这个 agent 有哪些。 */
  async function takeOptions(reply) {
    const mine = asked += 1;
    const result = await reply;
    takeFacts(result?.contextUsage?.current);
    const name = agent();
    const catalog = result?.models?.length || !name ? null : await host.call('agentSession.modelCatalog', { agent: name, sessionId }).catch(() => null);
    if (mine < shown) return;
    shown = mine;
    optionsAt = now();
    patch({ options: readOptions(result, catalog?.models) });
  }

  function subscribe(mine) {
    step = 'stream';
    const live = () => mine === round;
    const params = { sessionId, ...(cursor ? { cursor } : {}), capabilities: { textAppend: 1 } };
    host.subscribe('agentSession.subscribe', params, (event) => { if (live()) takeEvent(event); }, (reason) => { if (live()) again(reason ?? '断了'); }).then((undo) => {
      if (!live()) { undo(); return; }
      release = undo;
      if (heardAt !== null) return;
      step = 'first';
      quietTimer = win.setTimeout(arrived, QUIET_MS);
    }, (error) => { if (live()) again(error.message); });
  }

  async function open() {
    const mine = round += 1;
    const live = () => mine === round;
    [step, began, took, heardAt] = ['hosts', now(), null, null];
    // 断着的时候，问到了才算又接上
    if (state.link !== 'lost') patch({ link: 'opening' });
    try {
      // 刚听过的，直接从听到的地方接，和下面那两句一起走；主机要还连着。
      const resumed = Boolean(host && cursor && now() - cursorAt < RESUME_MS);
      if (resumed) subscribe(mine);
      const { candidate, options, tail } = await locate();
      if (!live()) return;
      host = candidate;
      patch({ host: host.id, ...(state.link === 'lost' ? { link: 'opening' } : {}) });
      takeOptions(options).catch(() => {});
      if (!resumed) step = 'tail';
      // 从现在写到的地方接着听。不带位置也能订，但服务端会先把最近十轮整个发来，最多 1 MB，反而更慢。
      const page = (await tail.catch(() => null))?.page;
      if (!live()) return;
      // 流里来的更新，已经来了就听流的
      if (heardAt === null) {
        if (Number.isInteger(page?.fence)) fence = page.fence;
        takeTurn(page?.latestTurn?.turn, true);
      }
      if (resumed) return;
      cursor = null;
      reached(page?.liveCursor ?? page?.window?.newest);
      subscribe(mine);
    } catch (error) {
      if (live()) again(error.message);
    }
  }

  /** 这一条不听了：退订，之后迟到的都不算。 */
  function drop() {
    round += 1;
    // 接着的话，是一直听到刚才的
    if (heardAt !== null) cursorAt = now();
    heardAt = null;
    release?.();
    release = null;
    for (const id of [timer, quietTimer]) win.clearTimeout(id);
    timer = 0;
    hush();
  }

  function again(reason) {
    if (!awake || timer) return;
    drop();
    why = String(reason).slice(0, 80);
    if (NO_STREAM.test(why)) { patch({ link: 'none' }); return; }
    patch({ link: 'lost' });
    timer = win.setTimeout(() => { timer = 0; open(); }, RETRY_MS[Math.min(retry, RETRY_MS.length - 1)]);
    retry += 1;
  }

  async function refreshOptions() {
    if (host && awake) await takeOptions(host.call('agentSession.options', { sessionId }));
  }

  return {
    sessionId,
    get host() { return host; },
    get fence() { return fence; },
    get awake() { return awake; },
    now: () => state,
    refreshOptions,
    /** 切走这一阵没人盯着 Orca 的按钮，切回来对一遍。刚问过的不再问。 */
    recheck() { if (state.link === 'live' && now() - optionsAt > 2000) refreshOptions().catch(() => {}); },
    /** Orca 已经答应换强度了：先写上，再等它把整份报来。 */
    picked(value) {
      const { options } = state;
      const level = options?.efforts.find((item) => item.value === value);
      if (!level) return;
      // 选之前问的，回来了也不算
      shown = asked + 1;
      patch({ options: { ...options, effort: value, effortLabel: level.label } });
    },
    /** 自检用：接到哪一步了，用了多久。 */
    progress: () => ({ link: state.link, remote: host ? host.id !== 'local' : null, step: STEPS[step], why: ['lost', 'none'].includes(state.link) ? why : '', ms: Math.round(took ?? now() - began) }),
    /** 主机断了马上知道，不等自己这条流慢慢发现；连回来马上去接，不等下一次重试。 */
    hostChanged(id, ready) {
      if (!awake) return;
      if (!ready) {
        if (id === host?.id) again('那台主机断开了');
      } else if (timer && (!host || id === host.id)) {
        win.clearTimeout(timer);
        timer = 0;
        retry = 0;
        open();
      }
    },
    wake() {
      if (awake) return;
      awake = true;
      retry = 0;
      open();
    },
    rest() {
      if (!awake) return;
      drop();
      awake = false;
      patch({ link: 'rest' });
    },
  };
}

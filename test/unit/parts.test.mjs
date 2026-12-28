// 八个部件的“意思”：给一份状态，看算出来要画什么。都是纯计算，不起 Orca。
import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { checkPart, checkPainter, createParts } from '../../src/page/kernel/parts.js';
import { TITLE } from '../../src/identity.mjs';
import { createPanels, nearest } from '../../src/page/kernel/panels.js';
import { createStore } from '../../src/page/kernel/store.js';
import { createPages } from '../../src/daemon/pages.mjs';
import { flowOf } from '../../src/shared/level.mjs';
import { measuredText, resetText } from '../../src/shared/when.mjs';
import { isValidSetting } from '../../src/shared/settings-schema.mjs';
import buddies from '../../src/parts/buddies.js';
import effort from '../../src/parts/effort.js';
import gauges from '../../src/parts/gauges.js';
import modelsPart from '../../src/parts/models.js';
import quotaPart from '../../src/parts/quota.js';
import settingsPart from '../../src/parts/settings.js';
import scene from '../../src/parts/scene.js';
import send from '../../src/parts/send.js';

const t = (zh) => zh;
const moment = (name, ask = null) => ({ name, since: 0, ask, tool: null });
const input = { button: 'send', frame: 'input' };

test('每个部件都合规，朴素皮肤给每个部件都画了，slot 也对', async () => {
  for (const file of fs.readdirSync(new URL('../../src/parts/', import.meta.url)).filter((name) => name.endsWith('.js'))) {
    const def = (await import(`../../src/parts/${file}`)).default;
    assert.deepEqual(checkPart(def), [], file);
    assert.equal(def.id, file.slice(0, -3));
    if (def.fallback) continue;
    const painter = (await import(`../bench/skins/plain/draw/${file}`)).default;
    assert.deepEqual(checkPainter(painter, def.scope), [], file);
  }
});

test('scene：时刻、上下文、出字快慢', () => {
  const look = (patch) => scene.view({ moment: moment('idle'), input, context: null, speed: null, ...patch }, { t });
  assert.deepEqual(look({}), { now: 'idle', ask: null, button: 'send', level: null, full: false, flow: null });
  assert.deepEqual(look({ moment: moment('wait', 'question'), context: { percent: 75 } }), { now: 'wait', ask: 'question', button: 'send', level: 75, full: false, flow: null });
  assert.equal(look({ context: { percent: 75.6 } }).full, true);
  assert.equal(look({ context: { percent: 130 } }).level, 100);
  assert.equal(look({ context: { percent: null, used: 10 } }).level, null);
  // 出字越快越大，不超过 1；没在出字就是 null；没量到先当中等
  const flows = [5, 30, 70, 200].map((now) => flowOf(moment('write'), { now }));
  assert.ok(flows.every((x, i) => x >= 0 && x <= 1 && (!i || x > flows[i - 1])), String(flows));
  assert.equal(flowOf(moment('think'), { now: 50 }), null);
  assert.equal(flowOf(moment('write'), null), 0.5);
});

test('send：只说键是什么、什么时刻', () => {
  assert.deepEqual(send.view({ moment: moment('think'), input: { button: 'stop', frame: 'input' } }, { t }), { button: 'stop', now: 'think', ask: null });
});

// ── 其余六个 ────────────────────────────────────────────

const NOW = Date.UTC(2026, 11, 25, 4, 0);
const slot = (name, used, extra = {}) => ({ name, group: null, minutes: null, used, resetsAt: NOW + 2 * 3600_000 + 44 * 60_000, at: NOW - 4 * 60_000, exact: true, from: 'measured', ...extra });
/** 照后台那样：账本一台主机一份，再并成一个号一页。 */
const paged = (list) => ({ known: true, list, pages: createPages({ now: () => NOW }).arrange(list) });
const quota = paged([
  { provider: 'claude', host: 'local', balance: null, windows: [slot('session', 38), slot('weekly', 21, { resetsAt: NOW + 3 * 86_400_000 }), slot('fableWeekly', 91)] },
  { provider: 'codex', host: 'local', balance: null, windows: [slot('session', null, { at: null, resetsAt: null }), slot('weekly', 12, { at: NOW - 3 * 3600_000 })] },
  { provider: 'magpie:claude', host: 'local', balance: null, windows: [slot('session', 99)] },
  { provider: 'deepseek', host: 'local', balance: { list: [{ currency: 'USD', amount: 3.5 }], at: NOW - 60_000 }, windows: [] },
]);
const claude = { id: 'c1', kind: 'session', host: 'local', agent: 'claude' };
const models = [
  { id: 'claude-opus-5-6', label: 'Opus 5.6', hint: '难题' }, { id: 'claude-fable-5-2', label: 'Fable 5.2', hint: null },
  { id: 'claude-haiku-5-5', label: 'Haiku 5.5', hint: null }, { id: 'glm-5', label: 'GLM 5', hint: null },
];
const efforts = [{ value: 'low', label: 'Low' }, { value: 'xhigh', label: 'XHigh' }, { value: 'brand-new', label: 'Brand New' }];
const options = { model: { id: 'claude-opus-5-6', label: 'Opus 5.6' }, models, effort: 'xhigh', effortLabel: 'XHigh', efforts, effortsKnown: true };
const unsure = { ...options, effort: 'medium', effortLabel: 'Medium', efforts: [], effortsKnown: false }; // 它还在写时换到没去过的模型：Orca 知道现在是哪档，还不知道一共几档
const settings = { enabled: true, skin: null, sky: 'orca', motion: 'lively', buddies: true, readouts: ['quota', 'speed', 'context'], modelPicker: 'suite', language: 'auto' };
const extra = { t, now: NOW };

test('gauges：额度取这个对话自己那份，读不到就空着', () => {
  const look = (patch) => gauges.view({ context: null, speed: null, cache: null, options, chat: claude, quota, settings, panel: null, ...patch }, extra);
  const view = look({ context: { percent: 24 }, panel: 'quota' });
  assert.deepEqual(view.show, ['quota', 'speed', 'level']);
  assert.deepEqual(view.quota, [{ name: '五小时', left: 62, low: false, stale: false }, { name: '每周', left: 79, low: false, stale: false }]);
  assert.deepEqual([view.level, view.full, view.cache, view.open], [24, false, null, 'quota']);
  assert.deepEqual([view.model, view.effort], [{ name: 'Opus 5.6', vendor: 'Claude' }, { label: '极高' }]);
  // 用 Fable 时，每周写更紧的那个
  assert.deepEqual(look({ options: { ...options, model: models[1] } }).quota.map((item) => [item.name, item.left, item.low]), [['五小时', 62, false], ['每周', 9, true]]);
  // 五小时刚重置、还没新读数：不写；半小时前的读数标成旧的
  assert.deepEqual(look({ chat: { ...claude, agent: 'codex' }, options: { ...options, model: { id: 'gpt-6', label: 'GPT-6' } } }).quota, [{ name: '每周', left: 88, low: false, stale: true }]);
  // Claude 会话里用着别家的模型（走网关），不能拿订阅的额度充数
  assert.deepEqual(look({ options: { ...options, model: { id: 'glm-5', label: 'GLM 5' } } }).quota, []);
  assert.deepEqual(look({ chat: { ...claude, host: 'far' } }).quota, [], '远端主机的号是另一份');
  // 终端对话、还没选过模型：写 agent 的名字，照样点得开
  assert.deepEqual(look({ options: null, quota: { known: false, list: [] } }).model, { name: 'Claude', vendor: 'Claude' });
  assert.equal(look({ options: { ...options, efforts: [] } }).effort, null, '真没有强度：Orca 还记着上个模型亲手选的那档，也不写');
});

test('gauges：Orca 说得出现在是哪档就写，不管知不知道一共几档；说不出就不替它编', () => {
  const label = (patch, how = t) => gauges.view({ context: null, speed: null, cache: null, options: { ...unsure, ...patch }, chat: claude, quota, settings, panel: null }, { t: how, now: NOW }).effort?.label ?? null;
  assert.equal(label({}), '中');
  assert.equal(label({}, (_zh, en) => en), 'Medium');
  assert.equal(label({ effort: 'brand-new', effortLabel: 'Brand New' }), 'Brand New', '不认识的用原话');
  assert.equal(label({ effort: null, effortLabel: null }), null, '按停以后换到没去过的模型');
  assert.equal(label({ effort: null, effortLabel: null, efforts, effortsKnown: true }), '', '按停以后还在原来的模型上：几档知道，哪档不知道。按钮留着能点，不写档位');
});

test('速率：写的时候读数条上有，写完就没有；平均值只在额度面板里', () => {
  const both = (speed) => [
    gauges.view({ context: null, speed, cache: null, options, chat: claude, quota, settings, panel: null }, extra).speed,
    quotaPart.view({ quota, chat: claude, context: null, speed, cache: null, panel: 'quota' }, { ...extra, mine: quotaPart.start }).session.speed,
  ];
  assert.deepEqual(both({ now: 52.4, average: 41.6 }), [52, 52], '在写');
  assert.deepEqual(both({ now: null, average: 41.6 }), [null, 42], '写完');
  assert.deepEqual(both(null), [null, null], '没数据');
});

test('gauges：选了用 Orca 原来的菜单，就不开我们的', () => {
  const calls = [];
  const make = (state) => gauges.actions({ get state() { return state; }, act: { openModelMenu: () => calls.push('orca') }, panel: { toggle: (name) => calls.push(name) } });
  make({ settings, options }).toggle('models');
  make({ settings: { ...settings, modelPicker: 'orca' }, options }).toggle('effort');
  make({ settings, options: { ...options, models: [] } }).toggle('models');
  make({ settings: { ...settings, modelPicker: 'orca' }, options }).toggle('quota');
  assert.deepEqual(calls, ['models', 'orca', 'orca', 'quota']);
});

test('models：按哪家分开，搜得到，额度对得上才写', async () => {
  const look = (mine = {}, patch = {}) => modelsPart.view({ options, chat: claude, quota, panel: 'models', ...patch }, { t, mine: { ...modelsPart.start, ...mine } });
  const view = look();
  assert.deepEqual(view.groups.map((group) => [group.vendor, group.models.map((model) => [model.name, model.left, model.low, model.on])]), [
    ['Claude', [['Opus 5.6', 62, false, true], ['Fable 5.2', 9, true, false], ['Haiku 5.5', 62, false, false]]], ['Zhipu', [['GLM 5', null, false, false]]],
  ]);
  assert.deepEqual([view.open, view.aim, view.groups[0].models[0].hint, view.groups[0].models[1].hint], [true, 'claude-opus-5-6', '难题', null]);
  const found = look({ query: 'fable5' });
  assert.deepEqual(found.groups.flatMap((group) => group.models.filter((model) => model.match).map((model) => model.id)), ['claude-fable-5-2']);
  assert.equal(found.aim, 'claude-fable-5-2');
  assert.equal(look({ query: '没有这个' }).aim, null);
  // 换成了就关；没换成写明原因，面板留着
  for (const [reply, closed, error] of [[{ ok: true }, 1, null], [{ ok: false, reason: '不行' }, 0, '不行']]) {
    let mine = { ...modelsPart.start }; let shut = 0;
    const deeds = modelsPart.actions({ get state() { return { options }; }, keep: (patch) => { mine = { ...mine, ...patch }; }, act: { choose: async () => reply }, panel: { close: () => { shut += 1; } } });
    await deeds.pick('claude-haiku-5-5');
    assert.deepEqual([shut, mine.error, mine.busy], [closed, error, null]);
  }
});

test('effort：有几档给几档，叫法和 Orca 一样，不认识的用原话', () => {
  const view = effort.view({ options, panel: null }, { t, mine: effort.start });
  assert.deepEqual([view.open, view.at, view.model, view.aim], [false, 1, 'Opus 5.6', 'xhigh']);
  assert.deepEqual(view.stops, [{ value: 'low', label: '低' }, { value: 'xhigh', label: '极高' }, { value: 'brand-new', label: 'Brand New' }]);
  const none = (options, mine = {}) => { const { stops, words } = effort.view({ options, panel: 'effort' }, { t, mine: { ...effort.start, ...mine } }); return [stops, words.none]; };
  assert.deepEqual(none({ ...options, effort: null, efforts: [] }), [[], '这个模型没有强度可调']);
  assert.deepEqual(none(unsure), [[], '再说一句话，就知道有几档了'], '不知道有几档，不能说成没有');
  assert.deepEqual(none(unsure, { asking: true }), [[], '正在问有几档…']);
});

test('effort：不知道有几档时，每次打开先重新问一次 Orca；知道就不问', async () => {
  const asked = [];
  const act = { refreshOptions: () => new Promise((resolve) => asked.push(resolve)) };
  const { panels, trouble, toggle, now, chat } = panelRoom([effort], { settings }, { chat: claude, options: unsure }, act);
  const none = () => now(effort).view.words.none;
  const settled = () => new Promise((resolve) => setImmediate(resolve));
  toggle(effort);
  assert.deepEqual([asked.length, none()], [1, '正在问有几档…']);
  asked[0]({ ok: true });
  await settled();
  assert.equal(none(), '再说一句话，就知道有几档了');
  panels.close();
  toggle(effort);
  assert.equal(asked.length, 2, '再打开再问');
  chat.store.set({ options });
  asked[1]({ ok: true });
  await settled();
  assert.deepEqual(now(effort).view.stops.map((stop) => stop.value), ['low', 'xhigh', 'brand-new'], '问到了就摆出来');
  panels.close();
  toggle(effort);
  assert.equal(asked.length, 2, '已经知道，不用问');
  assert.deepEqual(trouble, []);
});

test('quota：两个圈、几时重置、几点测的、余额、还能写多少', () => {
  const look = (mine = {}, patch = {}) => quotaPart.view({ quota, chat: claude, context: { used: 48_000, size: 200_000, percent: 24 }, speed: null, cache: { percent: 85.7 }, panel: 'quota', ...patch }, { ...extra, mine: { ...quotaPart.start, ...mine } });
  const view = look();
  assert.deepEqual(view.tabs.map((tab) => [tab.name, tab.on]), [['Claude', true], ['Claude · 网关', false], ['Codex', false], ['DeepSeek', false]]);
  assert.deepEqual(view.rings, [
    { group: null, name: '每周', left: 79, low: false, resets: '3 天后重置', at: '4 分钟前测的', exact: true },
    { group: null, name: '五小时', left: 62, low: false, resets: '2 小时 44 分后重置', at: '4 分钟前测的', exact: true },
  ]);
  assert.deepEqual(view.rest.map((ring) => [ring.name, ring.left, ring.low]), [['Fable 每周', 9, true]]);
  assert.deepEqual(view.session, { speed: null, cache: 86, used: 48_000, size: 200_000, toCompact: 102_000 });
  const codex = look({ tab: 'local|codex' });
  assert.deepEqual(codex.rings.map((ring) => [ring.name, ring.left, ring.at]), [['每周', 88, codex.rings[0].at], ['五小时', null, null]]);
  assert.match(codex.rings[0].at, /^\d\d:\d\d测的$/);
  const poor = look({ tab: 'local|deepseek' });
  assert.deepEqual([poor.rings, poor.balance], [[], { text: '$3.50', at: '1 分钟前测的', spent: null }]);
  assert.equal(look({}, { quota: { known: false, list: [], pages: [] } }).note, '读不到额度');
  assert.equal(measuredText({ at: NOW - 5 * 60_000, exact: false }, NOW, t), '不晚于 5 分钟前');
  assert.equal(resetText(NOW - 1, NOW, t), '刚重置，等新读数');
  assert.equal(resetText(NOW + 30 * 60_000, NOW, (_zh, en) => en), 'Resets in 30m');
});

test('buddies：自己那只一直在，别人干活才露面，最多四只，出错的不庆祝', () => {
  const agent = (id, state, more = {}) => ({ id, state, outcome: null, agent: 'codex', title: `活 ${id}`, host: 'local', ...more });
  const look = (list, name = 'idle', patch = {}) => buddies.view({ agents: { known: true, list }, chat: claude, moment: moment(name), context: { percent: 24 }, ...patch }, { t });
  assert.deepEqual(look([]), { list: [{ id: 'c1', state: 'idle', self: true, kind: 'claude', title: '这个对话', say: '等你说话' }], more: 0, level: 24 });
  for (const [name, state] of [['think', 'busy'], ['write', 'busy'], ['wait', 'waiting'], ['done', 'done'], ['fail', 'idle']]) assert.equal(look([], name).list[0].state, state, name);
  const view = look([agent('c1', 'work'), agent('a', 'wait'), agent('b', 'start'), agent('c', 'done', { outcome: 'failure' }), agent('d', 'work', { agent: 'claude' }), agent('e', 'work'), agent('f', 'leave')]);
  assert.deepEqual(view.list.map((one) => [one.id, one.state, one.self, one.kind]), [['c1', 'idle', true, 'claude'], ['a', 'waiting', false, 'other'], ['b', 'busy', false, 'other'], ['d', 'busy', false, 'claude']]);
  assert.equal(view.more, 1, '还有一个在忙的没露面；正要走的不算');
  assert.deepEqual(look([agent('c', 'done', { outcome: 'failure' }), agent('g', 'done', { outcome: 'success' })]).list.slice(1).map((one) => one.state).sort(), ['done', 'leave']);
});

test('settings：七项的现在值和可选值，改什么就存什么', () => {
  const state = { settings, saved: { ok: true, reason: null }, skins: { current: 'plain', error: null, list: [{ id: 'plain', name: { zh: '素', en: 'Plain' }, error: null }, { id: 'bad', name: { zh: '坏', en: 'Bad' }, error: '种子不全', retry: false }] }, sky: { from: 'dusk', to: 'night', mix: 0.2, scheme: 'dark' }, panel: null, language: 'zh' };
  const look = (patch = {}) => settingsPart.view({ ...state, ...patch }, { t, mine: settingsPart.start });
  const view = look();
  assert.deepEqual([view.open, view.on, view.follow.value, view.motion.value, view.buddies.value, view.show.value, view.picker.value, view.language.value, view.saved], [false, true, 'orca', 'lively', true, ['quota', 'speed', 'context'], 'suite', 'auto', null]);
  assert.deepEqual(view.skies.filter((sky) => sky.on).map((sky) => sky.id), ['dusk']);
  assert.deepEqual(view.skins[1], { id: 'bad', name: '坏', on: false, error: '这套现在用不了' }, '原始原因留给日志和命令行');
  const slow = { current: 'plain', error: null, list: [{ id: 'far', name: { zh: '远山', en: 'Far Hills' }, error: 'Runtime.evaluate 超时', retry: true }] };
  assert.equal(look({ skins: slow }).skins[0].error, '没换成，再点一次试试');
  assert.equal(settingsPart.view({ ...state, skins: slow, language: 'en' }, { t: (zh, en) => en, mine: settingsPart.start }).skins[0].error, 'Didn’t switch. Click it again');
  assert.match(look({ saved: { ok: false, reason: 'gone' } }).saved, /后台没在跑/);
  assert.match(look({ saved: { ok: false, reason: 'disk' } }).saved, /没存住，重启后会变回去/);
  assert.match(look({ saved: { ok: false, reason: 'refused' } }).saved, /再点一次/);
  const sent = [];
  const deeds = settingsPart.actions({ get state() { return state; }, set: (key, value) => sent.push([key, value]), keep() {}, panel: { toggle() {} } });
  for (const id of ['on', 'skin:bad', 'sky:dawn', 'follow:fixed', 'follow:clock', 'motion:still', 'buddies', 'show:cache', 'show:quota', 'picker:orca', 'language:en', '不认识:x']) deeds.pick(id);
  assert.deepEqual(sent, [['enabled', false], ['skin', 'bad'], ['sky', 'dawn'], ['sky', 'dusk'], ['sky', 'clock'], ['motion', 'still'], ['buddies', false],
    ['readouts', ['quota', 'context', 'speed', 'cache']], ['readouts', ['context', 'speed']], ['modelPicker', 'orca'], ['language', 'en']]);
  for (const [key, value] of sent) if (key !== 'skin') assert.ok(isValidSetting(key, value), key);
});

/** 真的部件内核和面板开关，配最小的假页面和一套什么都不画的皮肤，只看每个面板算出来要画什么。 */
function panelRoom(defs, windowState, chatState, act = {}) {
  const node = () => ({ style: {}, isConnected: true, setAttribute() {}, addEventListener() {}, append() {}, remove() {}, focus() {}, querySelector: () => null, attachShadow: () => node() });
  const win = { document: { createElement: node }, CSSStyleSheet: class { replaceSync() {} }, AbortController, addEventListener() {}, removeEventListener() {}, queueMicrotask };
  const scheduler = { request: (_owner, fn) => fn(), drop() {}, setAwake() {} };
  const windowStore = createStore({ motion: 'still', language: 'zh', panel: null, ...windowState });
  const chat = { store: createStore({ panel: null, ...chatState }) };
  const box = { append() {} };
  const trouble = [];
  const parts = createParts({
    win, scheduler, windowStore, baseSheet: null, language: () => 'zh', tokens: () => ({}), changeSetting() {}, refreshQuota() {},
    adapter: { actions: () => act }, panels: () => panels, report: (message) => trouble.push(message),
  });
  const panels = createPanels({
    win, scheduler, focusInput() {}, partOf: (name, where) => parts.panel(name, where),
    onChange: (before, after) => { for (const item of [before, after]) if (item) (item.chat?.store ?? windowStore).set({ panel: item === after ? after.name : null }); },
  });
  windowStore.watch((keys) => parts.changed(keys));
  chat.store.watch((keys) => parts.changed(keys, chat));
  const painter = (def) => ({ slot: def.scope === 'window' ? 'overlay' : 'above', mount() {} });
  for (const def of defs) parts.register(def);
  parts.useSkin({ id: 's', build: 's', assets: new Map(), draws: new Map(defs.map((def) => [def.id, painter(def)])) });
  parts.setPlaces([{ key: 'w', scope: 'window', store: null, chat: null, slot: () => box }, { key: 'c', scope: 'chat', store: chat.store, chat, slot: () => box }]);
  const where = (def) => (def.scope === 'window' ? null : chat);
  return { panels, trouble, chat, windowStore, toggle: (def) => panels.toggle(def.id, where(def)), now: (def) => parts.panel(def.id, where(def)) };
}

test('面板每次打开都从头来：搜过的字、停在哪个、翻到哪页，关上再开都不留', () => {
  const skins = { current: 'plain', error: null, list: [{ id: 'plain', name: { zh: '素', en: 'Plain' }, error: null, retry: false }] };
  const { panels, trouble, toggle, now } = panelRoom([modelsPart, effort, quotaPart, settingsPart],
    { settings, quota, skins, saved: { ok: true, reason: null }, sky: { from: 'day', to: 'day', mix: 0 } },
    { chat: claude, options });
  // 每个面板动一下手，和动过以后看哪几样
  const cases = [
    [modelsPart, (deeds) => { deeds.search('fable5'); deeds.aim('claude-fable-5-2'); }, (view) => [view.query, view.aim]],
    [effort, (deeds) => deeds.aim('low'), (view) => view.aim],
    [quotaPart, (deeds) => deeds.tab('local|codex'), (view) => [view.aim, view.tabs.find((tab) => tab.on).id]],
    [settingsPart, (deeds) => deeds.aim('buddies'), (view) => view.aim],
  ];
  for (const [def, touch, seen] of cases) {
    const other = def === modelsPart ? effort : modelsPart;
    for (const [how, shut] of [['关上', () => panels.close()], ['换开别的面板', () => toggle(other)]]) {
      toggle(def);
      const fresh = seen(now(def).view);
      assert.equal(now(def).view.open, true);
      touch(now(def).do);
      const used = seen(now(def).view);
      assert.notDeepEqual(used, fresh, `${def.id}：动过手该看得出来`);
      shut();
      assert.equal(now(def).view.open, false);
      if (!def.always) assert.deepEqual(seen(now(def).view), used, `${def.id}：正在收起时还是关上那一刻的样子`);
      toggle(def);
      assert.deepEqual([now(def).view.open, seen(now(def).view)], [true, fresh], `${def.id}：${how}再打开，没有从头来`);
      panels.close();
    }
  }
  assert.deepEqual(trouble, []);
});

test('额度面板开着时：又读到别家、几份并到一起，都停在原来那页；方向键走到哪就翻到哪', () => {
  const far = (item) => ({ ...item, host: 'far' });
  const [mine, codex, , purse] = quota.list;
  const { trouble, windowStore, toggle, now, panels } = panelRoom([quotaPart], { settings, quota: paged([far(codex), purse]), skins: null, saved: null, sky: null }, { chat: claude, options });
  const seen = () => { const { view } = now(quotaPart); return [view.tabs.find((tab) => tab.on).name, view.aim]; };
  toggle(quotaPart);
  assert.deepEqual(seen(), ['Codex', 'far|codex'], '还没读到这个对话那家，先停在第一页');
  windowStore.set({ quota: paged([mine, far(codex), purse]) });
  assert.deepEqual(seen(), ['Codex', 'far|codex'], '读到了也不跳走');
  windowStore.set({ quota: paged([mine, codex, far(codex), purse]) });
  assert.deepEqual(seen(), ['Codex', 'local|codex'], '和本机那份并成了一页');
  now(quotaPart).do.aim('local|deepseek');
  assert.deepEqual(seen(), ['DeepSeek', 'local|deepseek']);
  windowStore.set({ quota: paged([mine, codex, purse, { ...purse, provider: 'magpie:deepseek' }]) });
  assert.deepEqual(seen(), ['DeepSeek', 'local|deepseek']);
  panels.close();
  toggle(quotaPart);
  assert.deepEqual(seen(), ['Claude', 'local|claude'], '关了再开，回到这个对话那家');
  assert.deepEqual(trouble, []);
});

test('英文界面里没有漏网的中文', () => {
  const en = (_zh, text) => text;
  const say = { t: en, now: NOW };
  const all = [
    gauges.view({ context: { percent: 90 }, speed: null, cache: null, options, chat: claude, quota, settings, panel: null }, say),
    modelsPart.view({ options: { ...options, models: models.map((model) => ({ ...model, hint: null })) }, chat: claude, quota, panel: 'models' }, { ...say, mine: modelsPart.start }),
    ...[[options], [unsure], [unsure, true], [{ ...options, efforts: [] }]].map(([options, asking = false]) => effort.view({ options, panel: 'effort' }, { ...say, mine: { ...effort.start, asking } })),
    ...quota.list.map((item) => quotaPart.view({ quota, chat: claude, context: null, speed: null, cache: null, panel: 'quota' }, { ...say, mine: { ...quotaPart.start, tab: `local|${item.provider}` } })),
    quotaPart.view({ quota: paged([]), chat: claude, context: null, speed: null, cache: null, panel: 'quota' }, { ...say, mine: quotaPart.start }),
    ...['idle', 'think', 'write', 'wait', 'done', 'fail'].map((name) => buddies.view({ agents: { known: true, list: [] }, chat: claude, moment: moment(name, name === 'wait' ? 'approval' : null), context: null }, { t: en })),
    settingsPart.view({ settings, saved: { ok: false, reason: 'gone' }, skins: { current: null, error: null, list: [] }, sky: null, panel: null, language: 'en' }, { t: en, mine: settingsPart.start }),
  ];
  const left = JSON.stringify(all).replaceAll(TITLE.zh, '').replaceAll('"label":"中文"', '').match(/[\u4e00-\u9fff]+/g);
  assert.equal(left, null, String(left));
});

test('键盘：往哪边就选哪边最顺的那个', () => {
  const box = (id, left, top) => ({ id, box: { left, top, width: 40, height: 20 } });
  const all = [box('a', 0, 0), box('b', 100, 4), box('c', 0, 60), box('d', 110, 70)];
  const go = (from, way) => nearest(all.find((item) => item.id === from).box, all.filter((item) => item.id !== from), way)?.id ?? null;
  assert.deepEqual([go('a', [1, 0]), go('a', [0, 1]), go('d', [-1, 0]), go('d', [0, -1]), go('a', [-1, 0]), go('b', [0, -1])], ['b', 'c', 'c', 'b', null, null]);
});

/** 真的部件内核，挂着发送键和读数条，时间由测试推着走。drawn 记下每样每次画了什么。 */
function besideRoom() {
  let clock = 0;
  const timers = new Map();
  const node = () => ({ style: {}, setAttribute() {}, addEventListener() {}, append() {}, remove() {}, attachShadow: () => node() });
  const win = {
    document: { createElement: node }, CSSStyleSheet: class { replaceSync() {} }, AbortController, addEventListener() {}, removeEventListener() {}, queueMicrotask,
    setTimeout: (run, ms) => { const id = Symbol('t'); timers.set(id, { run, at: clock + ms }); return id; }, clearTimeout: (id) => timers.delete(id),
  };
  const windowStore = createStore({ motion: 'lively', language: 'zh', panel: null, settings, quota });
  const chat = { store: createStore({ panel: null, chat: claude, options, moment: moment('write'), input: { button: 'stop', frame: 'input' }, context: { percent: 24, used: 48000, size: 200000 }, speed: { now: 60, average: 50 }, cache: null }) };
  const parts = createParts({
    win, scheduler: { request: (_owner, fn) => fn(), drop() {}, setAwake() {} }, windowStore, baseSheet: null, language: () => 'zh', tokens: () => ({}), changeSetting() {}, refreshQuota() {},
    adapter: { actions: () => ({}) }, panels: () => null, report: assert.fail,
  });
  chat.store.watch((keys) => parts.changed(keys, chat));
  const drawn = { send: [], gauges: [] };
  const draws = [send, gauges].map((def) => [def.id, { slot: def.id === 'send' ? 'send' : 'tools', mount: () => ({ update: (view) => drawn[def.id].push(view) }) }]);
  for (const def of [send, gauges]) parts.register(def);
  parts.useSkin({ id: 's', build: 's', assets: new Map(), draws: new Map(draws) });
  parts.setPlaces([{ key: 'c', scope: 'chat', store: chat.store, chat, slot: () => ({ append() {} }) }]);
  const pass = (ms) => { for (const end = clock + ms; clock < end;) { clock += 50; for (const [id, timer] of [...timers]) if (timer.at <= clock) { timers.delete(id); timer.run(); } } };
  const speed = () => parts.panel('gauges', chat).view.speed ?? null;
  for (const list of Object.values(drawn)) list.length = 0;
  return { parts, drawn, timers, pass, set: (patch) => chat.store.set(patch), speed };
}

test('失焦但看得见：发送键马上变，停笔后的速率 2 秒内画上', () => {
  const room = besideRoom();
  room.parts.setFocused(false, true);
  room.set({ moment: moment('done') });
  room.set({ input: { button: 'off', frame: 'input' } });
  assert.equal(room.drawn.send.at(-1).button, 'off', '不用等，也不用点回窗口');
  room.drawn.gauges.length = 0;
  assert.notEqual(room.speed(), null);
  room.set({ speed: { now: null, average: 50 } });
  assert.equal(room.drawn.gauges.length, 0);
  room.pass(2000);
  assert.deepEqual([room.drawn.gauges.length, room.speed()], [1, null]);
  room.pass(20_000);
  assert.deepEqual([room.drawn.gauges.length, room.timers.size], [1, 0], '没变化就什么都不做');
});

test('失焦但看得见：一直在变，2 秒最多画一次，最后那次一定画上', () => {
  const room = besideRoom();
  room.parts.setFocused(false, true);
  for (let i = 0; i < 40; i += 1) { room.set({ speed: { now: 20 + i, average: 50 } }); room.pass(250); }
  assert.ok(room.drawn.gauges.length >= 4 && room.drawn.gauges.length <= 5, `10 秒画了 ${room.drawn.gauges.length} 次`);
  room.pass(2000);
  assert.equal(room.drawn.gauges.at(-1).speed, 59);
});

test('藏起来：不画，回来画一次', () => {
  const room = besideRoom();
  room.parts.setFocused(false, true);
  room.set({ speed: { now: 30, average: 50 } }); // 攒着的这一下，藏起来以后也不再画
  room.parts.setFocused(false, false);
  room.set({ speed: { now: null, average: 50 } });
  room.set({ input: { button: 'off', frame: 'input' } });
  room.set({ context: { percent: 31, used: 62000, size: 200000 } });
  room.pass(20_000);
  assert.deepEqual([room.drawn.send.length, room.drawn.gauges.length, room.timers.size], [0, 0, 0]);
  room.parts.setFocused(false, true); // 露出来了，还没点它
  assert.deepEqual([room.drawn.send.length, room.drawn.gauges.length, room.drawn.send[0].button, room.speed()], [1, 1, 'off', null]);
  room.parts.setFocused(true, true);
  assert.deepEqual([room.drawn.send.length, room.drawn.gauges.length], [1, 1]);
});

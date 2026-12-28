// 换皮肤的先后、和 Orca 的颜色一起变、发送键挪位。页面用最小的假货搭，只看先后和结果。
import assert from 'node:assert/strict';
import test from 'node:test';
import { createSkins } from '../../src/page/skins.js';
import { createSpread } from '../../src/page/spread.js';
import { createCurtain } from '../../src/page/adapter/curtain.js';

const seed = { hue: 1, tint: 0.01, accent: { h: 1, c: 0.1 }, glow: 0.3 };
const def = { skies: { dawn: seed, day: seed, dusk: seed, night: seed } };
const tick = () => new Promise((resolve) => setImmediate(resolve));

function room({ spread, late } = {}) {
  const log = [];
  const alive = new Set();
  const win = {
    performance, atob, TextDecoder, Blob,
    URL: { createObjectURL: () => { const url = `u${alive.size}-${log.length}-${Math.random()}`; alive.add(url); return url; }, revokeObjectURL: (url) => alive.delete(url) },
    createImageBitmap: async () => ({ close() {} }),
  };
  const skins = createSkins({
    win, spread, late,
    swap: (skin) => {
      if (skin) for (const item of skin.assets.values()) assert.ok(alive.has(item.url), `${skin.id} 换上时素材已经没了`);
      log.push(skin?.id ?? null);
      return null;
    },
  });
  const wear = async (id) => {
    skins.stageSkin(id, def);
    const used = skins.use({ id, build: id, assets: ['a.svg'] });
    const last = await skins.stageAsset(id, 'a.svg', 'image/svg+xml', 'eA==');
    return await used ?? last;
  };
  return { log, alive, skins, wear };
}

test('接连点两套：后一套的素材不会被提前放掉，最后停在后点的那套', async () => {
  const gates = [];
  const { log, alive, wear } = room({ spread: (change, { first }) => (first ? change() : new Promise((resolve) => gates.push(() => resolve(change())))) });
  await wear('old');
  const one = wear('one');
  await tick();
  const two = wear('two');
  await tick();
  assert.equal(gates.length, 2, '两套都到了要换的那一步');
  gates.forEach((open) => open());
  assert.equal((await one).skipped, true, '前一套不用再换了');
  assert.equal((await two).ok, true);
  assert.deepEqual(log, ['old', 'two']);
  assert.equal(alive.size, 1, '只留着现在这套的素材');
  // 换到一半又点回现在这套：停在现在这套
  const three = wear('three');
  await tick();
  assert.equal((await wear('two')).ok, true);
  gates.at(-1)();
  assert.equal((await three).skipped, true);
  assert.deepEqual([log.at(-1), alive.size], ['two', 1]);
});

test('先点的那套开闸更晚，也盖不掉后点的；晚到的料不收', async () => {
  const gates = [];
  const { log, alive, skins, wear } = room({ spread: (change, { first }) => (first ? change() : new Promise((resolve) => gates.push(() => resolve(change())))) });
  await wear('old');
  const all = [wear('one')];
  await tick();
  all.push(wear('two'));
  await tick();
  gates[1]();
  gates[0]();
  await Promise.all(all);
  assert.deepEqual(log, ['old', 'two']);
  assert.equal(await skins.stageAsset('one', 'late.svg', 'image/svg+xml', 'eA=='), null);
  assert.equal(alive.size, 1);
  skins.destroy();
  assert.equal(alive.size, 0);
});

test('不急的素材换好以后才到：收下并说一声；换走了就不收，跟着那套一起放掉', async () => {
  const came = [];
  const { alive, skins, wear } = room({ late: (name) => came.push(name) });
  await wear('old');
  assert.equal(await skins.stageAsset('old', 'b.more.svg', 'image/svg+xml', 'eA=='), null);
  assert.deepEqual([came, alive.size], [['b.more.svg'], 2]);
  await skins.stageAsset('old', 'b.more.svg', 'image/svg+xml', 'eA==');
  assert.deepEqual([came.length, alive.size], [1, 2], '送重了不算');
  await wear('new');
  assert.equal(alive.size, 1, '上一套后来的也放掉了');
  await skins.stageAsset('old', 'c.more.svg', 'image/svg+xml', 'eA==');
  assert.deepEqual([came.length, alive.size], [1, 1]);
});

test('后台等不及了：还没换上的作罢，刚好已经换上的也退回 Orca 原样，素材都放掉', async () => {
  const gates = [];
  const { log, alive, skins, wear } = room({ spread: (change, { first }) => (first ? change() : new Promise((resolve) => gates.push(() => resolve(change())))) });
  await wear('old');
  const slow = wear('new');
  await tick();
  const given = skins.use({ id: 'new', build: 'new', assets: ['a.svg'], error: '等了很久' });
  gates.forEach((open) => open());
  assert.equal((await slow).skipped, true, '缓过来以后不能又自己换上');
  assert.deepEqual([(await given).ok, log], [false, ['old', null]]);
  assert.equal(alive.size, 0);
  // 话到的时候正好已经换上了
  await wear('again');
  const late = skins.use({ id: 'again', build: 'again', assets: ['a.svg'], error: '等了很久' });
  gates.at(-1)();
  assert.equal((await late).ok, false);
  assert.deepEqual([log.at(-1), alive.size], [null, 0]);
});

/** 假的窗口：能收事件，View Transitions 由测试推着走。send 直接交给监听的人，好冒充鼠标真的点了一下。 */
function fakeWindow() {
  const moves = [];
  const heard = [];
  const doc = {
    hidden: false, documentElement: { name: 'html' }, elementFromPoint: () => null,
    startViewTransition(update) {
      const move = { skipped: false, skipTransition() { move.skipped = true; move.end(); } };
      move.ready = Promise.resolve();
      move.finished = new Promise((resolve) => { move.end = resolve; });
      move.go = update;
      moves.push(move);
      return move;
    },
  };
  class CSSStyleSheet { text = ''; replaceSync(text) { this.text = text; } }
  const win = Object.assign(new EventTarget(), { document: doc, CSSStyleSheet, AbortController, innerWidth: 1000, innerHeight: 800, setTimeout: (...args) => setTimeout(...args), clearTimeout: (id) => clearTimeout(id) });
  const listen = win.addEventListener.bind(win);
  win.addEventListener = (type, fn, options) => { heard.push([type, fn]); listen(type, fn, options); };
  const send = (event) => heard.filter(([type]) => type === event.type).forEach(([, fn]) => fn(event));
  return { doc, moves, win, send };
}

test('漫开：从发送键开始；静止、看不见、正在选字时直接换', async () => {
  const { doc, moves, win } = fakeWindow();
  let calm = false;
  const spread = createSpread({ win, origin: () => ({ x: 900, y: 700 }), calm: () => calm });
  const run = () => { let changed = 0; const out = spread.run(() => { changed += 1; return changed; }); return { out, count: () => changed }; };
  const one = run();
  assert.equal(one.count(), 0, '等浏览器拍好旧样子');
  assert.match(spread.sheet.text, /circle at 900px 700px/);
  assert.doesNotMatch(spread.sheet.text, /view-transition-name: none/, '拍旧样子时整页都要拍进去');
  moves[0].go();
  assert.equal(await one.out, 1);
  assert.match(spread.sheet.text, /:root \{ view-transition-name: none/, '换完以后新页面不进快照，才点得着');
  moves[0].end();
  await tick();
  assert.equal(spread.sheet.text, '', '漫完就收干净');
  // 组字期间
  win.dispatchEvent(new Event('compositionstart'));
  assert.equal(run().out, 1);
  win.dispatchEvent(new Event('compositionend'));
  calm = true;
  assert.equal(run().out, 1);
  calm = false;
  doc.hidden = true;
  assert.equal(run().out, 1);
  doc.hidden = false;
  assert.equal(moves.length, 1);
  // 还在漫就轮到直接换：把没漫完的收掉
  run();
  calm = true;
  assert.equal(moves[1].skipped, false);
  assert.equal(run().out, 1);
  assert.equal(moves.pop().skipped, true);
  calm = false;
  await tick();
  // 换的时候出错要说出来
  const bad = spread.run(() => { throw new Error('坏了'); });
  moves[1].go();
  await assert.rejects(bad, /坏了/);
  // 前一次的收尾不能把后一次的样式清掉
  const [a, b] = [run(), run()];
  moves[2].go(); moves[2].end(); await a.out; await tick();
  assert.notEqual(spread.sheet.text, '');
  moves[3].go(); moves[3].end(); await b.out; await tick();
  assert.equal(spread.sheet.text, '');
  spread.destroy();
});

test('拍旧样子的那一小段里点的，拍完补给真正点中的那个，一下不丢也不重', async () => {
  const { doc, moves, win, send } = fakeWindow();
  const got = [];
  const button = { closest: () => ({ focus: () => got.push('得到焦点') }), dispatchEvent: (event) => { got.push(event.type); send(event); return true; } }; // 补发的也会再经过监听的人
  doc.elementFromPoint = () => ({ shadowRoot: { elementFromPoint: () => button } });
  class Mouse { constructor(type, from = {}) { Object.assign(this, { clientX: from.clientX, clientY: from.clientY, type, isTrusted: false }); } preventDefault() { this.stopped = true; } stopImmediatePropagation() {} }
  const real = (type, target = doc.documentElement) => { const event = Object.assign(new Mouse(type, { clientX: 5, clientY: 6 }), { isTrusted: true, target }); send(event); return Boolean(event.stopped); };
  let sights = 0;
  const spread = createSpread({ win, origin: () => ({ x: 0, y: 0 }), calm: () => false, onSight: () => { sights += 1; } });
  assert.equal(real('pointerdown'), false, '平时点空白处不归我们管');
  // 整下都落在拍照时
  spread.run(() => 1);
  assert.equal(spread.blind, true);
  for (const type of ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click']) assert.equal(real(type), true);
  moves[0].go();
  assert.deepEqual(got, [], '还没拍完');
  await tick();
  assert.deepEqual([got.splice(0), spread.blind, spread.moving, sights], [['pointerdown', 'mousedown', '得到焦点', 'pointerup', 'mouseup', 'click'], false, true, 1]);
  assert.equal(real('click'), false, '漫开时浏览器自己分得清，不插手');
  moves[0].end();
  await tick();
  // 拍照时按下，拍完才松手：松手浏览器分得清，click 会落空，补上
  spread.run(() => 1);
  real('pointerdown'); real('mousedown');
  moves[1].go();
  await tick();
  assert.equal(real('pointerup', button), false);
  assert.equal(real('click'), true);
  assert.deepEqual(got.splice(0), ['pointerdown', 'mousedown', '得到焦点', 'click']);
  assert.equal(real('pointerdown', button), false);
  assert.equal(real('click'), false);
  moves[1].end();
  await tick();
  spread.run(() => 1);
  real('click');
  spread.destroy();
  assert.deepEqual([got.splice(0), spread.moving, spread.blind], [['click'], false, false], '卸载时也不吞掉');
});

test('浏览器迟迟不拍旧样子：不等了，只换一次', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { moves, win } = fakeWindow();
  const spread = createSpread({ win, origin: () => ({ x: 0, y: 0 }), calm: () => false });
  let count = 0;
  const out = spread.run(() => { count += 1; return 'ok'; });
  t.mock.timers.tick(1000);
  assert.equal(await out, 'ok');
  moves[0].go();
  assert.deepEqual([count, moves[0].skipped], [1, true]);
});

/** 假的 <html>：style 上的变量、Orca 自己样式里的旧值、我们钉的，三层叠起来就是看得见的颜色。改了就在微任务里通知，和真的一样。 */
function fakeRoot(inline, builtin = {}) {
  const vars = new Map(Object.entries(inline));
  const attrs = new Map();
  let watcher = null;
  let records = [];
  const note = (attributeName) => { if (!watcher) return; if (!records.length) queueMicrotask(() => { const now = records; records = []; if (now.length && watcher) watcher(now); }); records.push({ attributeName }); };
  const style = {
    [Symbol.iterator]: () => vars.keys(), getPropertyValue: (name) => vars.get(name) ?? '',
    setProperty: (name, value) => { vars.set(name, value); note('style'); }, removeProperty: (name) => { vars.delete(name); note('style'); },
  };
  const root = {
    style, getAttribute: (name) => (name === 'style' ? JSON.stringify([...vars]) : attrs.get(name) ?? null),
    setAttribute: (name, value) => { if (name === 'style') { vars.clear(); for (const [key, item] of JSON.parse(value)) vars.set(key, item); } else attrs.set(name, value); note(name); },
  };
  let pins = {};
  class CSSStyleSheet { replaceSync(text) { pins = Object.fromEntries([...text.matchAll(/(--[\w-]+): (.*?) !important;/g)].map((m) => [m[1], m[2]])); } }
  class MutationObserver { constructor(fn) { this.fn = fn; } observe() { watcher = this.fn; } disconnect() { watcher = null; records = []; } takeRecords() { records = []; return []; } }
  const seen = (name) => { const value = pins[name] ?? vars.get(name) ?? builtin[name] ?? ''; return value === 'initial' ? '' : value; };
  return { root, seen, win: { document: { documentElement: root }, MutationObserver, CSSStyleSheet, getComputedStyle: () => ({ getPropertyValue: seen }), setTimeout: (...args) => setTimeout(...args).unref(), clearTimeout } };
}
const settled = async (promise) => { let done = false; promise?.then(() => { done = true; }); await tick(); return done; };

test('Orca 的颜色先钉着，和皮肤同一下露出来；零星写的那几笔不算到了，也一笔不丢', async () => {
  const { root, seen, win } = fakeRoot({ '--bg': 'old', '--gone': 'was' }, { '--card': 'builtin' });
  const curtain = createCurtain({ win });
  assert.equal(curtain.ready(), null, '没在等就不耽误');
  curtain.hold();
  root.style.setProperty('--early', 'new');
  await tick();
  assert.deepEqual([seen('--early'), await settled(curtain.ready())], ['', false], '先写的一笔：钉住，接着等');
  root.style.setProperty('--bg', 'new');
  root.style.setProperty('--card', 'new');
  root.style.removeProperty('--gone');
  root.setAttribute('data-plugin-app-theme', '');
  await tick();
  assert.deepEqual(['--bg', '--card', '--gone', '--early'].map(seen), ['old', 'builtin', 'was', ''], '画出来之前都是旧样子');
  assert.equal(await settled(curtain.ready()), true);
  root.style.setProperty('--bg', 'newer');
  await tick();
  assert.equal(seen('--bg'), 'old');
  curtain.drop();
  assert.deepEqual([...['--bg', '--card', '--gone', '--early'].map(seen), curtain.ready()], ['newer', 'new', '', 'new', null], 'Orca 写的一笔不丢，以最后一次为准');
  root.style.setProperty('--bg', 'later');
  await tick();
  assert.equal(seen('--bg'), 'later', '放开以后不再管');
});

test('Orca 说没换：不用等', async () => {
  const { seen, win } = fakeRoot({ '--bg': 'old' });
  const curtain = createCurtain({ win });
  curtain.hold();
  assert.equal(await settled(curtain.ready()), false);
  curtain.settled(false);
  assert.equal(await settled(curtain.ready()), true);
  curtain.drop();
  curtain.drop();
  assert.equal(seen('--bg'), 'old');
});

// 整套接起来：真的适配层、部件内核和八个部件的“意思”，配一个假页面和一套什么都不画的皮肤。
import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { ANCHORS } from '../../src/page/adapter/anchors.js';
import { createSuite } from '../../src/page/suite.js';
import plain from '../bench/skins/plain/skin.js';

/** 只够搭起一个对话的假元素：属性、孩子、大小。 */
function element(attrs = {}, parts = {}) {
  const given = new Map(Object.entries(attrs));
  const box = { left: 0, top: 0, right: 600, bottom: 500, width: 600, height: 500, x: 0, y: 0 };
  const kids = [];
  return {
    nodeType: 1, isConnected: true, parentElement: null, adoptedStyleSheets: [], classList: { contains: () => true },
    style: { setProperty() {}, removeProperty() {} },
    append(...list) { for (const kid of list) { kid.parentElement = this; kids.push(kid); } },
    remove() {}, addEventListener() {}, removeEventListener() {}, contains: () => false, closest: () => null,
    attachShadow: () => element(),
    querySelector: (css) => parts[css] ?? kids.find((kid) => css === `[${kid.names?.()[0]}="${kid.getAttribute(kid.names()[0])}"]`) ?? null,
    querySelectorAll: () => [],
    names: () => [...given.keys()],
    getAttribute: (name) => given.get(name) ?? null, hasAttribute: (name) => given.has(name),
    setAttribute: (name, value) => given.set(name, String(value)), removeAttribute: (name) => given.delete(name),
    getClientRects: () => [box], getBoundingClientRect: () => box,
  };
}

function page() {
  const root = element({}, { [ANCHORS.scope.css]: element({ 'data-native-chat-composer-scope': 'agent-session:s' }) });
  const quiet = { addEventListener() {}, removeEventListener() {} };
  class Watcher { observe() {} disconnect() {} takeRecords() { return []; } }
  const doc = {
    ...quiet, hidden: false, hasFocus: () => true, body: element(), documentElement: Object.assign(element(), { lang: 'zh' }), adoptedStyleSheets: [], activeElement: null,
    createElement: () => element(), querySelector: () => null, querySelectorAll: (css) => (css === ANCHORS.root.css ? [root] : []),
  };
  const later = new Set();
  return Object.assign({
    ...quiet, document: doc, innerWidth: 1000, innerHeight: 700, performance, queueMicrotask, AbortController, navigator: { language: 'zh' },
    CSSStyleSheet: class { replaceSync() {} }, MutationObserver: Watcher, ResizeObserver: Watcher, matchMedia: () => ({ ...quiet, matches: false }), getComputedStyle: () => ({}),
    setTimeout: (run, ms) => { const id = setTimeout(run, ms); later.add(id); return id; }, clearTimeout, setInterval: () => 0, clearInterval() {}, requestAnimationFrame: () => 1, cancelAnimationFrame() {},
    api: { runtime: { call: async () => ({}) } },
  }, { close: () => later.forEach(clearTimeout) });
}

test('旧版外观在就让开；它卸掉以后不用刷新窗口，几秒内自己出来', async () => {
  const win = page();
  // 旧版在的时候两个都有。它卸载时只删后一个，前一个一直留着。
  win.__orcaPrismI18n = {};
  win.__orcaPrismTeardown = () => {};
  const suite = createSuite(win, 'b1');
  const ids = [];
  for (const file of fs.readdirSync(new URL('../../src/parts/', import.meta.url)).filter((name) => name.endsWith('.js'))) {
    const def = (await import(`../../src/parts/${file}`)).default;
    ids.push(def.id);
    suite.register(def);
    suite.stageDraw('s1', def.id, { slot: def.scope === 'window' ? 'window' : 'under', mount() {} });
  }
  suite.stageSkin('s1', plain);
  const mounted = () => suite.info().parts.filter((part) => part.mounted === 1).map((part) => part.id);
  try {
    suite.receive({ settings: { enabled: true } });
    assert.equal((await suite.useSkin({ id: 's', build: 's1', assets: [] })).error, null);
    assert.deepEqual([suite.info().legacy, mounted()], [true, []]);

    delete win.__orcaPrismTeardown;
    // 数据没变化时后台什么都不推，只是每 5 秒来取一次数。没人干活的时候也得出得来。
    await suite.collect({ agents: true });
    assert.deepEqual([suite.info().legacy, mounted()], [false, ids]);

    win.__orcaPrismTeardown = () => {};
    suite.receive({});
    assert.deepEqual(mounted(), [], '旧版又装回来，照样让开');
    delete win.__orcaPrismTeardown;
    suite.receive({});
    assert.deepEqual(mounted(), ids, '后台推数据时也看一眼');
  } finally {
    suite.destroy();
    win.close();
  }
});

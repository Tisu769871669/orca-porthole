// 换皮肤没等到回话时，看页面上到底挂着哪一版。窗口用最小的假货：只会答“换上”和“现在挂着哪版”。
import assert from 'node:assert/strict';
import test from 'node:test';
import { OrcaWindow } from '../../src/daemon/orca-link.mjs';

const skin = (build, id = 'sea') => ({ id, build, error: null, scripts: [{ name: '天色', kind: 'skin', source: `stage ${build}` }], assets: [] });
const late = () => Promise.reject(Object.assign(new Error('Runtime.evaluate 超时'), { late: true }));

/** answers：每次叫它“换上”时怎么答。'ok' 马上换上；数字是不回话，被看到第几次时才换上（Infinity 是一直没换上）。 */
function page(...answers) {
  const seen = { shown: null, looks: 0, orders: [] };
  let coming = null;
  const connection = {
    async send(method, { expression = '' } = {}) {
      if (method !== 'Runtime.evaluate') return { identifier: 'x' };
      const value = (it) => ({ result: { value: it } });
      const order = /\.useSkin\((.*)\)$/s.exec(expression);
      if (order) {
        const now = JSON.parse(order[1]);
        seen.orders.push(now);
        if (now.error) { seen.shown = null; coming = null; return value({ id: now.id, ok: false, error: now.error, ms: 0 }); }
        const answer = answers.shift();
        if (answer === 'ok') { seen.shown = now.build; return value({ id: now.id, ok: true, error: null, ms: 1 }); }
        coming = { build: now.build, at: seen.looks + answer };
        return late();
      }
      if (expression.endsWith('.stats().skinBuild')) {
        seen.looks += 1;
        if (coming && seen.looks >= coming.at) seen.shown = coming.build;
        return value(seen.shown);
      }
      return late(); // 代码也没等到回话
    },
  };
  const win = new OrcaWindow({ connection }, 'target', 'session');
  win.patience = { moreMs: 60, everyMs: 5, askMs: 50 };
  const notes = [];
  return { seen, win, notes, wear: (one) => win.useSkin(one, (note) => notes.push(note)) };
}

test('回话慢，其实换上了：算成功，也记得现在是哪套', async () => {
  for (const at of [1, 3]) { // 一问就已经换上；多等一会儿才换上
    const { seen, win, notes, wear } = page(at);
    assert.deepEqual(await wear(skin('b1')), { id: 'sea', ok: true, error: null, ms: 0 });
    assert.deepEqual([win.worn, seen.looks, seen.orders.length, notes], ['b1', at, 1, []], '不该说代码没跑起来');
    await wear(skin('b1'));
    assert.equal(seen.orders.length, 1, '已经是这套了，不用再换一遍');
  }
});

test('一直没换上：说挂不上，并叫页面退回原样，免得过一会儿自己又换上', async () => {
  const { seen, win, wear } = page(Infinity);
  const result = await wear(skin('b1'));
  assert.deepEqual([result.ok, result.retry, win.worn], [false, true, null], '皮肤没毛病，再点一次多半就好');
  assert.match(result.error, /还没换上/);
  assert.ok(seen.looks > 3, '多看了几次才下结论');
  assert.deepEqual(seen.orders.map((order) => [order.build, Boolean(order.error)]), [['b1', false], ['b1', true]]);
});

test('不急的素材换好以后再送：不算在“换上”里，送过不重送，换走了就不送', async () => {
  const sent = [];
  const connection = { async send(method, { expression = '' } = {}) {
    if (method !== 'Runtime.evaluate') return { identifier: 'x' };
    const order = /\.useSkin\((.*)\)$/s.exec(expression);
    if (order) { const now = JSON.parse(order[1]); sent.push(`换 ${now.build} ${now.assets}`); return { result: { value: { id: now.id, ok: true, error: null, ms: 1 } } }; }
    const asset = /\.stageAsset\("(\w+)", "([^"]+)"/.exec(expression);
    if (asset) sent.push(`送 ${asset[1]} ${asset[2]}`);
    return { result: { value: null } };
  } };
  const win = new OrcaWindow({ connection }, 'target', 'session');
  win.patience = { laterMs: 5 };
  const file = (name) => ({ name, mime: 'application/octet-stream', base64: 'AA==', later: name.includes('.more.') });
  const sea = { ...skin('b1'), assets: [file('a.bin'), file('a.more.bin')] };
  await win.useSkin(sea);
  assert.deepEqual(sent, ['换 b1 a.bin', '送 b1 a.bin'], '换的时候只等急的');
  await win.trailing;
  assert.equal(sent.at(-1), '送 b1 a.more.bin');
  const count = sent.length;
  await win.useSkin(sea);
  await win.trailing;
  assert.equal(sent.length, count, '已经送齐了');
  await win.useSkin({ ...sea, build: 'b2' });
  await win.useSkin({ ...skin('b3'), assets: [] });
  await win.trailing;
  await new Promise((resolve) => setTimeout(resolve, 20));
  assert.ok(!sent.includes('送 b2 a.more.bin'), '中途换走了，上一套剩下的不送');
});

test('改了文件重新换同一套：名字一样，要看版本', async () => {
  const slow = page('ok', 4);
  await slow.wear(skin('b1'));
  assert.equal((await slow.wear(skin('b2'))).ok, true);
  assert.deepEqual([slow.win.worn, slow.seen.looks], ['b2', 4], '前几次看到的是旧版，不能当成换好了');
  const stuck = page('ok', Infinity);
  await stuck.wear(skin('b1'));
  assert.equal((await stuck.wear(skin('b2'))).ok, false);
  assert.equal(stuck.win.worn, null);
});

test('页面真的报错、连接断了，不再等，照实说', async () => {
  const win = new OrcaWindow({ connection: { send: () => Promise.reject(new Error('调试连接断了')) } }, 'target', 'session');
  await assert.rejects(win.useSkin(skin('b1')), /连接断了/);
});

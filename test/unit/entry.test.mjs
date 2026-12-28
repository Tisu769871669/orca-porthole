// 设置入口放哪：照 Orca 1.4.322 量来的尺寸搭一条假顶栏，标题、标签、窗口怎么变由测试说，时间也由测试推着走。
import assert from 'node:assert/strict';
import test from 'node:test';
import { ANCHORS } from '../../src/page/adapter/anchors.js';
import { createEntrySpot, gapsIn } from '../../src/page/adapter/entry.js';

const TOP = 35;

/** @param now 一开始的样子：chat 对话滚上去多少（里面的按钮跟着往上走）；files 右边栏的列表滚上去多少；width 窗口宽；titles 每个标签想要多宽；more “⋯”左边多出来的按钮占多宽；menu 弹着菜单没有；status 有没有状态栏；side 左边栏多宽 */
function orca(now) {
  let page;
  let clock = 0;
  let pinned = false;
  const timers = new Map();
  const watchers = [];
  const heard = new Map();
  const node = (name, left, right, { strip = null, top = 5, bottom = 31, parent = null, floating = false, cuts = false, position = 'static' } = {}) => ({
    name, parentElement: parent, style: { position, overflowX: cuts ? 'auto' : 'visible', overflowY: cuts ? 'auto' : 'visible' }, cuts, shown: strip ? [Math.max(left, strip.box.left), Math.min(right, strip.box.right)] : [left, right],
    box: { left, right, top, bottom, width: right - left, height: bottom - top },
    getBoundingClientRect() { return this.box; },
    matches: (css) => css === ANCHORS.tab.css && name === '标签',
    floating, closest: (css) => (css === ANCHORS.tabs.css ? strip : floating && css.includes('[role=menu]') ? {} : null),
  });

  function draw() {
    const { width, titles = [], more = 0, status = true, side = 320, menu = false, chat = 0, files = 0 } = now;
    const body = node('窗口', 0, width, { top: 0, bottom: 700 });
    const bar = node('标签栏那一条', side + 1, width - 154, { top: 0, bottom: 36, parent: body });
    const dots = width - 190; // “⋯”
    const room = dots - 46 - 26 - (side + 1); // Orca 总在“+”和“⋯”中间留 46
    const wants = titles.map((want) => Math.min(220, Math.max(88, want)));
    const sum = (list) => list.reduce((all, one) => all + one + 6, 6);
    const over = sum(wants) - room;
    const sizes = over > 0 ? wants.map((want) => Math.max(88, want - over / wants.length)) : wants;
    const end = side + 1 + Math.min(sum(sizes), room);
    const strip = titles.length ? node('标签框', side + 1, end, { parent: bar }) : null;
    const talk = node('对话', side + 1, width, { top: 36, bottom: 640, parent: body, cuts: true });
    const list = node('右边栏的列表', width - 300, width, { top: 80, bottom: 676, parent: body, cuts: true });
    let x = side + 7;
    const tabs = sizes.map((size) => { const tab = node('标签', x, x + size, { strip, parent: strip }); x += size + 6; return tab; });
    page = {
      strip, bar, end, status: status ? node('状态栏', 0, width, { top: 676, bottom: 700, parent: body }) : null, side: node('左边栏', 0, side, { top: 0, bottom: 676, parent: body }),
      taken: [
        ...[[10, 35], [39, 61], [69, 101], [264, 286], [286, 308]].map(([left, right]) => node('左边栏顶上', left, right, { parent: body })),
        ...tabs, ...(strip ? [node('+', end, end + 26, { parent: bar })] : []),
        node('⋯', dots, dots + 24, { parent: bar }), ...(more ? [node('多出来的', dots - 2 - more, dots - 2, { parent: bar })] : []), node('收起右边栏', width - 153, width - 121, { parent: body }),
        ...[0, 1, 2, 3, 4, 5].map((i) => node('对话里的', width - 190 + i * 24, width - 166 + i * 24, { top: 60 + i * 9 - chat, bottom: 84 + i * 9 - chat, parent: talk })),
        node('对话里浮着的', width - 260, width - 200, { top: 90 - chat, bottom: 114 - chat, parent: node('消息', side + 1, width, { top: 80 - chat, bottom: 200 - chat, parent: talk, position: 'relative' }), position: 'absolute' }),
        ...[0, 10, 20, 30].map((i) => node('列表里的', width - 290, width - 20, { top: 90 + i * 22 - files, bottom: 110 + i * 22 - files, parent: list })),
        ...(menu ? [node('菜单里的搜索框', end - 6, end + 256, { top: 30, bottom: 66, parent: body, floating: true })] : []),
        ...(status ? [[14, 119], [width - 107, width - 14]].map(([left, right]) => node('状态栏上的', left, right, { top: 680, bottom: 696, parent: page?.status ?? body })) : []),
      ],
    };
  }
  draw();
  class Watcher { constructor(tell) { this.tell = tell; this.nodes = []; watchers.push(this); } observe(target, how) { this.nodes.push([target, how]); } disconnect() { this.nodes = []; } }
  const win = {
    get innerWidth() { return now.width; }, innerHeight: 700, performance: { now: () => clock },
    document: {
      querySelectorAll: (css) => (css === ANCHORS.tabs.css ? [page.strip].filter(Boolean) : page.taken),
      querySelector: (css) => (css === ANCHORS.status.css ? page.status : css === ANCHORS.sidebar.css ? page.side : null),
    },
    navigator: { windowControlsOverlay: { visible: true, getTitlebarAreaRect: () => ({ left: 0, right: now.width - 113, height: TOP }) } },
    setTimeout: (run, ms) => { const id = Symbol('t'); timers.set(id, { run, at: clock + ms }); return id; }, clearTimeout: (id) => timers.delete(id),
    MutationObserver: Watcher, ResizeObserver: Watcher,
    getComputedStyle: (one) => one.style,
    addEventListener: (type, run) => heard.set(type, run), removeEventListener: (type) => heard.delete(type),
  };
  let moves = 0;
  const spot = createEntrySpot({ win, pinned: () => pinned, onMove: () => { moves += 1; } });
  /** 入口压着谁了，没有就是空的。 */
  const pressed = () => {
    const at = spot.get();
    const seen = (one) => { let { top, bottom } = one.box; for (let up = one.parentElement; up; up = up.parentElement) if (up.cuts) [top, bottom] = [Math.max(top, up.box.top), Math.min(bottom, up.box.bottom)]; return bottom > top && bottom > at.top && top < at.top + at.height; };
    return page.taken.filter((one) => at && !one.floating && seen(one) && one.shown[1] > one.shown[0]
      && one.shown[1] > at.left && one.shown[0] < at.left + at.width).map((one) => one.name);
  };
  const check = () => { assert.deepEqual(pressed(), [], `压着了：${JSON.stringify([now, spot.get()])}`); return spot.get(); };
  spot.start();
  spot.notice();
  return {
    check, timers, watchers, stop: spot.stop,
    get moves() { return moves; },
    get end() { return page.end + 26; },
    get bar() { return page.bar; },
    /** Orca 变了一下。不推时间，看的就是“马上”。 */
    change(patch) {
      const resized = patch.width && patch.width !== now.width;
      now = { ...now, ...patch };
      draw();
      if (resized) heard.get('resize')();
      else watchers[0].tell();
      return check();
    },
    pin(value) { pinned = value; spot.notice(); return check(); },
    pass(ms) {
      const until = clock + ms;
      for (;;) {
        const [id, next] = [...timers].filter(([, timer]) => timer.at <= until).sort((a, b) => a[1].at - b[1].at)[0] ?? [];
        if (!next) break;
        clock = Math.max(clock, next.at);
        timers.delete(id);
        next.run();
      }
      clock = until;
      return check();
    },
  };
}

const SHORT = [88, 100, 100];
const LONG = [88, 220, 220];
const like = ({ width, edge }) => `${edge === 'top' ? '右上' : '下面'}${width === 96 ? '宽' : '窄'}`;

test('一条横带里空着的几段，从右往左', () => {
  const taken = [[0, 300], [400, 420], [900, 940]];
  assert.deepEqual(gapsIn(taken, 0, 1000), [[940, 1000], [420, 900], [300, 400]]);
  assert.deepEqual(gapsIn(taken, 410, 930), [[420, 900]]);
  assert.deepEqual(gapsIn([[0, 1000]], 0, 1000), []);
  assert.deepEqual(gapsIn([], 0, 50), [[0, 50]]);
});

test('标题从短到长再到短：只在右上角变窄、变宽，不去左边', () => {
  const page = orca({ width: 1000, titles: SHORT });
  const right = () => { const at = page.check(); assert.ok(at.edge === 'top' && at.left >= page.end, JSON.stringify(at)); return like(at); };
  assert.equal(right(), '右上宽');
  page.change({ titles: LONG });
  assert.equal(right(), '右上窄', '让位不等');
  page.change({ titles: SHORT });
  assert.equal(right(), '右上窄', '变宽要等');
  page.pass(2900);
  assert.equal(right(), '右上窄');
  page.change({ titles: LONG });
  page.change({ titles: SHORT });
  page.pass(2900);
  assert.equal(right(), '右上窄', '中间又变长过，重新数');
  page.pass(200);
  assert.equal(right(), '右上宽');
  assert.equal(page.moves, 3, '一共只动了三次：放好、变窄、变宽');
  assert.equal(page.timers.size, 0, '没有更好的可等，就不留定时器');
});

test('只差一点点够宽时不变宽，免得差一两个字就来回换', () => {
  const page = orca({ width: 1000, titles: LONG });
  // “+”到“⋯”之间：宽的要 108，多要 24 才变
  const room = (free) => ({ titles: [88, 88, 810 - free - 26 - 6 - 327 - 94 - 94] });
  page.change(room(120));
  page.pass(60_000);
  assert.equal(like(page.check()), '右上窄');
  page.change(room(133));
  assert.equal(like(page.pass(3100)), '右上宽');
  // 已经是宽的，挤到刚够用也不用动
  assert.equal(like(page.change(room(109))), '右上宽');
  assert.equal(like(page.change(room(107))), '右上窄');
});

test('标签开满：右边还剩一条缝就留在右边，没有了去状态栏，空出来稳住几秒才回来', () => {
  const many = Array(9).fill(150);
  const page = orca({ width: 1000, titles: many });
  assert.equal(like(page.check()), '右上窄', 'Orca 自己留的 46 够放图标；滚出去的标签不算占着右边');
  assert.equal(like(page.change({ more: 40 })), '下面宽');
  assert.equal(like(page.change({ more: 0 })), '下面宽');
  assert.equal(like(page.pass(2900)), '下面宽');
  assert.equal(like(page.pass(200)), '右上窄');
  page.change({ more: 40 });
  page.change({ more: 0, titles: SHORT });
  assert.equal(like(page.pass(3100)), '右上宽', '回来时直接到最好的，不多走一步');
});

test('弹出菜单盖在上面，一会儿就走，入口不用让', () => {
  const page = orca({ width: 1000, titles: Array(9).fill(150) });
  const before = page.check();
  assert.deepEqual([page.change({ menu: true }), page.change({ menu: false }), page.moves], [before, before, 1]);
});

test('两处都放不下才在顶栏里随便找一处；一有地方，还是稳住几秒再回去', () => {
  const page = orca({ width: 1000, titles: Array(9).fill(150), more: 40, status: false });
  assert.ok(page.check().left < 300 && page.check().edge === 'top', '总得有个入口');
  page.change({ more: 0 });
  assert.ok(page.pass(2900).left < 300);
  assert.ok(page.pass(200).left > page.end);
});

test('设置面板开着：不变宽、不搬回来，该让还是让；关上以后重新数几秒', () => {
  const page = orca({ width: 1000, titles: LONG });
  page.change({ titles: SHORT });
  page.pass(2000);
  page.pin(true);
  page.pass(60_000);
  assert.equal(like(page.check()), '右上窄');
  assert.equal(like(page.change({ width: 1280 })), '右上窄', '改窗口大小也不变宽');
  assert.equal(like(page.change({ titles: Array(12).fill(150), more: 40 })), '下面宽', '压着了还是要让');
  page.change({ titles: SHORT, more: 0 });
  assert.equal(like(page.pass(60_000)), '下面宽');
  assert.equal(like(page.pin(false)), '下面宽');
  assert.equal(like(page.pass(2900)), '下面宽', '开着的那段时间不算');
  assert.equal(like(page.pass(200)), '右上宽');
});

test('窗口大小变了马上重算，不用等', () => {
  const page = orca({ width: 1000, titles: LONG });
  assert.deepEqual([1280, 1000, 1280].map((width) => like(page.change({ width }))), ['右上宽', '右上窄', '右上宽']);
});

test('没有标签时也不去左边栏顶上；收起左边栏、还没画好时都不出错', () => {
  const page = orca({ width: 1000 });
  assert.ok(page.check().left > 320);
  assert.ok(page.change({ side: 160 }).left > 320);
  const blank = orca({ width: 100, status: false });
  assert.equal(blank.check(), null);
  assert.equal(like(blank.change({ width: 1000 })), '右上宽');
});

test('盯着标签栏里的字和大小；拆掉以后都放手', () => {
  const page = orca({ width: 1000, titles: SHORT });
  const [changes, sizes] = page.watchers;
  const how = changes.nodes.find(([node]) => node === page.bar)?.[1];
  assert.ok(how?.characterData && how.childList && how.subtree, '改标题只改字，也要听得见');
  assert.ok(sizes.nodes.some(([node]) => node.name === '标签框'));
  page.change({ titles: LONG });
  page.change({ titles: SHORT });
  assert.equal(page.timers.size, 1);
  page.stop();
  assert.deepEqual([page.timers.size, changes.nodes.length, sizes.nodes.length], [0, 0, 0]);
});

test('随便变两千次：任何时候都不压着 Orca 的按钮，好地方够宽时三秒内一定回去', () => {
  let seed = 7;
  const roll = (n) => { seed = (seed * 48271) % 2147483647; return seed % n; };
  const page = orca({ width: 1280, titles: SHORT });
  for (let i = 0; i < 2000; i += 1) {
    const what = roll(10);
    if (what < 5) page.change({ titles: Array.from({ length: 1 + roll(9) }, () => 60 + roll(200)) });
    else if (what < 6) page.change({ width: 900 + roll(1000) });
    else if (what < 7) page.change({ more: roll(3) * 20 });
    else if (what < 8) page.pin(roll(2) === 1);
    else page.pass(roll(4000));
  }
  page.pin(false);
  page.change({ width: 1280, titles: SHORT, more: 0 });
  assert.equal(like(page.pass(3000)), '右上宽');
});

test('对话、右边栏的列表滚起来，看不见的按钮不算占着，入口一动不动', () => {
  const bar = orca({ width: 1280, titles: [120] });
  const at = bar.check();
  assert.equal(at.edge, 'top');
  const moves = bar.moves;
  for (let far = 0; far <= 700; far += 7) {
    assert.deepEqual(bar.change({ chat: far }), at, `对话滚了 ${far}`);
    bar.pass(50);
  }
  for (let far = 0; far <= 700; far += 7) assert.deepEqual(bar.change({ files: far }), at, `列表滚了 ${far}`);
  assert.equal(bar.moves, moves);
  // 状态栏那条也一样：入口在最下面时，列表滚过去也不动
  const low = orca({ width: 1000, titles: Array(8).fill(200), more: 40 });
  const spot = low.check();
  assert.equal(spot?.edge, 'bottom', JSON.stringify(spot));
  for (let far = 0; far <= 700; far += 7) assert.deepEqual(low.change({ files: far }), spot, `列表滚了 ${far}`);
  bar.stop();
  low.stop();
});

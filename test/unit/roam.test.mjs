// 伙伴走动：不出范围、不撞、随时能打断、不重样。用启明真的素材说明，快进着过几分钟，不画。
import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { BEAT_MS } from '../../src/shared/beat.mjs';
import { Companions } from '../../src/skins/_kit/companions.js';
import { owl } from '../../src/skins/_kit/habits.owl.js';
import { rabbit } from '../../src/skins/_kit/habits.rabbit.js';
import { sea } from '../../src/skins/_kit/habits.sea.js';
import { CompanionLife } from '../../src/skins/_kit/life.js';
import { CompanionRoam } from '../../src/skins/_kit/roam.js';
import { mainRidge } from '../../src/skins/yuanshan/lib/hills.js';

const { dice, free, spot, trip, deal, Pace } = CompanionRoam;
const { Life } = CompanionLife;

const habits = { ...sea, ...owl, ...rabbit };

const near = (a, b, by = 0.001) => assert.ok(Math.abs(a - b) <= by, `${a} 和 ${b} 差得太多`);

test('能待的地方：去掉别人占着的，连同他正要去的', () => {
  const me = { half: 50 };
  assert.deepEqual(free(me, [], [[0, 300]]), [[0, 300]]);
  assert.deepEqual(free(me, [{ x: 150, half: 42 }], [[0, 300]]), [[0, 50], [250, 300]]);
  assert.deepEqual(free(me, [{ x: 60, half: 42, to: 150 }], [[0, 300]]), [[250, 300]]);
  assert.deepEqual(free(me, [{ x: 150, half: 200 }], [[0, 300]]), [], '挤满了');
  assert.deepEqual(free(me, [{ x: 900, half: 42 }], [[0, 300], [500, 600]]), [[0, 300], [500, 600]], '离得远的不影响');
  assert.equal(spot(140, me, [{ x: 150, half: 42 }], [[0, 300]]), 50);
  assert.equal(spot(140, me, [{ x: 150, half: 200 }], [[0, 300]]), null);
});

test('挑一趟：水面上的不穿过别人，潜水的能过去；步子凑整，走不开就不走', () => {
  const rand = dice(5);
  const others = [{ x: 200, half: 42 }];
  for (let i = 0; i < 400; i += 1) {
    const me = { x: rand() * 90, half: 50 };
    const swim = trip(me, others, [[0, 400]], { min: 10, max: 300 }, rand);
    assert.ok(swim === null || swim.to <= 100 + 1e-6 && swim.to >= 0);
    const dive = trip(me, others, [[0, 400]], { min: 200, max: 400, over: true }, rand);
    assert.ok(dive.to >= 300 && dive.to <= 400);
    const row = trip(me, [], [[0, 400]], { min: 30, max: 200, step: 40, give: 0.15 }, rand);
    near(Math.abs(row.to - me.x), row.n * 40 * row.k);
    assert.ok(row.k >= 0.85 - 1e-9 && row.k <= 1.15 + 1e-9 && row.to >= -1e-6 && row.to <= 400);
    const pull = trip(me, [], [[0, 400]], { min: 30, max: 200, step: 41 }, rand);
    assert.equal(pull.k, 1, '拽绳子的步子不能伸缩，不然绳子会打滑');
  }
  assert.equal(trip({ x: 50, half: 50 }, [], [[40, 60]], { min: 30 }, rand), null, '没地方走');
  assert.equal(trip({ x: 150, half: 50 }, others, [[0, 400]], { min: 5 }, rand), null, '和别人挤着时，水面上走不开');
});

test('下一件：不连着做同一件，每样都轮得到', () => {
  const rand = dice(9);
  const seen = [];
  const cards = ['a', 'b', 'c', 'd'].map((name) => ({ name, w: 1 }));
  const count = {};
  for (let i = 0; i < 400; i += 1) {
    const { name } = deal(cards, seen.slice(-6), rand);
    assert.notEqual(name, seen.at(-1));
    seen.push(name);
    count[name] = (count[name] ?? 0) + 1;
  }
  for (const name of 'abcd') assert.ok(count[name] > 60, `${name} 只轮到 ${count[name]} 次`);
  assert.equal(deal([], [], rand), null);
});

test('走走停停：一直在动会累，歇一阵又行', () => {
  const pace = new Pace(0.4, 30);
  let now = 0;
  for (; now < 20; now += 0.1) pace.tick(now, true);
  assert.equal(pace.tired, false, '画面正动着，别的跟着动不多费');
  pace.tick(now, false);
  assert.equal(pace.tired, true);
  for (; now < 60; now += 0.1) pace.tick(now, true);
  assert.equal(pace.tired, true, '一直不停也不行');
  now = 20;
  pace.share = 0.5;
  pace.last = now;
  for (; now < 40; now += 0.1) pace.tick(now, false);
  assert.equal(pace.tired, false);
});

// ── 过日子 ──
const head = (file, skin = 'qiming') => { const bytes = fs.readFileSync(fileURLToPath(new URL(`../../src/skins/${skin}/assets/${file}`, import.meta.url))); return JSON.parse(bytes.subarray(4, 4 + bytes.readUInt32LE(0))).clips; };
const FILMS = { seal: { ...head('seal.bin'), ...head('seal.more.bin') }, crab: { ...head('crab.bin'), ...head('crab.more.bin') }, owl: { ...head('owl.bin', 'ziwu'), ...head('owl.more.bin', 'ziwu') }, rabbit: { ...head('rabbit.bin', 'yuanshan'), ...head('rabbit.more.bin', 'yuanshan') } };
const KIND = { rabbit: { who: 'rabbit', life: 'rabbit', half: 40, px: 24 }, owl: { who: 'owl', life: 'owl', half: 36, px: 25 }, seal: { who: 'seal', life: 'seal', half: 52, px: 26 }, crab: { who: 'crab', life: 'crab', half: 56, px: 24, fidgets: ['fidget', 'bubble', 'scuttle'] } };

/** 一片海：bays 是能走的几段，slow 是素材最多要解几秒。tick 往前走一小步，返回这一刻画出来的每一张。 */
function pond({ bays = [[391, 720]], seals = 2, seed = 1, me = 'idle', slow = 0 } = {}) {
  const ready = new Map();
  const wait = dice(seed + 77);
  const clip = (name, who) => { const key = `${who}/${name}`; if (!ready.has(key)) ready.set(key, { key, m: FILMS[who][name], at: at.now + wait() * slow }); const one = ready.get(key); return at.now >= one.at ? one : null; };
  const at = { now: 0, bays };
  const life = at.life = new Life({ seed, habits, clip, meta: (name, who) => FILMS[who][name] });
  life.shore(bays, true);
  const add = (id, kind, want, x) => { const pet = life.add({ id, x, y: 0 }, KIND[kind], 0, at.now); Object.assign(pet, { want, stay: kind === 'crab', self: kind === 'crab' }); life.settle(pet, x); return pet; };
  at.want = (pet, state) => { pet.want = state; pet.since = at.now; pet.partied = false; life.hurry(pet, at.now); };
  at.tick = (dt = 1 / 24) => {
    at.now += dt;
    let pace = 0;
    const seen = [];
    for (const pet of [...life.pets.values()]) { const step = life.step(pet, at.now); if (!step) continue; pace = Math.max(pace, step.fast ? 1 : step.quick ? 0.35 : 0); seen.push(...step.shows.map((show) => ({ ...show, pet }))); }
    life.pace.tick(at.now, pace);
    return seen;
  };
  at.add = add;
  at.crab = add('me', 'crab', me, bays.at(-1)[1]);
  at.seals = Array.from({ length: seals }, (_, i) => add(`s${i}`, 'seal', 'busy', bays.at(-1)[0] + i * 110));
  return at;
}
const under = (pet) => pet.node === 'U' || Boolean(pet.seg?.gap);
const name = (pet) => (pet.seg?.gap ? '水下' : `${pet.seg?.clip}.${pet.seg?.part}`);

test('走六七分钟：不出范围，看得见的不撞，看得见时不瞬移', () => {
  for (const [bays, seals, me, slow] of [[[[391, 720]], 2, 'idle', 0], [[[391, 720]], 2, 'busy', 3], [[[62, 90], [391, 720]], 3, 'busy', 0], [[[62, 90], [391, 720]], 3, 'idle', 2], [[[200, 1100]], 3, 'busy', 1], [[[300, 420]], 1, 'idle', 1], [[[300, 300]], 0, 'busy', 0]]) {
    const at = pond({ bays, seals, me, slow, seed: 11 + seals });
    const last = new Map();
    let close = 0;
    for (let i = 0; i < 400 * 24; i += 1) {
      at.tick();
      const pets = [...at.life.pets.values()];
      for (const pet of pets) {
        assert.ok(pet.node !== 'W' && pet.seg?.clip !== 'wait' && pet.seg?.clip !== 'pop', `${pet.id} 没在等人，却举了灯`);
        if (!under(pet)) assert.ok(bays.some(([a, b]) => pet.x >= a - 14 && pet.x <= b + 14), `${pet.id} 走到了 ${pet.x.toFixed(0)}（${name(pet)}），范围 ${JSON.stringify(bays)}`);
        const was = last.get(pet.id);
        if (was && !was.under && !under(pet)) assert.ok(Math.abs(pet.x - was.x) < 11, `${pet.id} 从 ${was.x.toFixed(0)} 跳到 ${pet.x.toFixed(0)}（${name(pet)}）`);
        last.set(pet.id, { x: pet.x, under: under(pet) });
      }
      const seen = pets.filter((pet) => !under(pet));
      for (const a of seen) for (const b of seen) if (a !== b && Math.abs(a.x - b.x) < a.half + b.half - 16) close += 1;
    }
    assert.equal(close, 0, `${JSON.stringify(bays)}：挨得太近`);
  }
});

test('半路又来一只：找空的地方露面，不和谁叠在一起', () => {
  for (let seed = 0; seed < 50; seed += 1) {
    const at = pond({ seed, seals: 1, bays: [[62, 90], [391, 720]], slow: seed % 3 });
    for (let i = 0; i < (3 + seed * 0.37) * 24; i += 1) at.tick();
    at.add('s9', 'seal', 'busy', 525);
    for (let i = 0; i < 12 * 24; i += 1) {
      at.tick();
      const seen = [...at.life.pets.values()].filter((pet) => !under(pet));
      for (const a of seen) for (const b of seen) assert.ok(a === b || Math.abs(a.x - b.x) >= a.half + b.half - 16, `第 ${seed} 回：${a.id} 在 ${a.x.toFixed(0)}（${name(a)}），${b.id} 在 ${b.x.toFixed(0)}（${name(b)}）`);
    }
  }
});

test('不管正在干什么，变成等你以后一秒多就举着灯站稳，之后不动', () => {
  const slow = [];
  const doing = new Set();
  for (let seed = 0; seed < 90; seed += 1) {
    const at = pond({ seed, seals: 1, me: seed % 2 ? 'busy' : 'idle' });
    for (let i = 0; i < (3 + (seed * 1.37) % 60) * 24; i += 1) at.tick();
    for (const pet of [at.crab, ...at.seals]) {
      if (pet.node === 'off') continue;
      const was = name(pet);
      doing.add(was);
      at.want(pet, 'waiting');
      let took = 0;
      while (pet.node !== 'W' && took < 4) { at.tick(1 / 60); took += 1 / 60; }
      slow.push([took, was, pet.id]);
      const { x } = pet;
      for (let i = 0; i < 200; i += 1) { at.tick(); assert.equal(pet.x, x, '举着灯就不动了'); assert.equal(pet.node, 'W'); }
    }
  }
  slow.sort((a, b) => b[0] - a[0]);
  const middle = slow[slow.length >> 1][0];
  assert.ok(middle < 1.3, `一半的时候要 ${middle.toFixed(2)} 秒`);
  assert.ok(slow[0][0] < 2.1, `最慢的一次 ${slow[0][0].toFixed(2)} 秒，当时在 ${slow[0][1]}`);
  assert.ok(doing.size > 14, `只试到 ${doing.size} 种动作`);
});

test('鼠标靠近就停下来看着他，走开了接着过日子', () => {
  for (let seed = 0; seed < 40; seed += 1) {
    const at = pond({ seed, seals: 1, me: seed % 2 ? 'busy' : 'idle' });
    for (let i = 0; i < (4 + (seed * 2.3) % 40) * 24; i += 1) at.tick();
    const pet = seed % 3 ? at.seals[0] : at.crab;
    if (under(pet)) continue;
    const { x } = pet;
    const was = name(pet);
    at.life.point({ x: x - 30, y: -20 });
    const leaping = /^(leap|row|plop)/.test(was); // 在半空、一桨划到一半，停不住，做完这一下
    let far = 0;
    for (let i = 0; i < 2 * 24; i += 1) { at.tick(); far = Math.max(far, Math.abs(pet.x - x)); }
    if (!leaping) assert.ok(far < 48, `${pet.id} 又走出去 ${far.toFixed(0)}，还怎么点（那时在 ${was}）`);
    const stood = pet.x;
    for (let i = 0; i < 6 * 24; i += 1) { at.tick(); at.life.point({ x: stood - 30, y: -20 }); }
    assert.ok(Math.abs(pet.x - stood) < 25, '鼠标还在，它就不走');
    at.life.point(null);
    for (let i = 0; i < 3 * 24; i += 1) at.tick();
    assert.equal(pet.near, 0);
  }
});

test('两分钟里换着花样，前后两段对不上', () => {
  const at = pond({ seals: 0, seed: 4 });
  const did = [];
  for (let i = 0; i < 240 * 24; i += 1) { at.tick(); const now = name(at.crab); if (did.at(-1) !== now) did.push(now); }
  const half = did.length >> 1;
  const acts = did.filter((item) => !/idle\.(breath|blink)/.test(item));
  assert.ok(new Set(acts).size >= 10, `四分钟只做了 ${[...new Set(acts)]}`);
  assert.notDeepEqual(did.slice(0, half), did.slice(half, half * 2));
});

test('安静档、素材没到齐：站着不走；窗口变窄：按比例挪回范围里', () => {
  const at = pond({ seals: 1, me: 'busy' });
  at.life.motion = 'quiet';
  const [a, b] = [at.crab.x, at.seals[0].x];
  for (let i = 0; i < 60 * 24; i += 1) at.tick();
  assert.deepEqual([at.crab.x, at.seals[0].x], [a, b]);
  at.life.motion = 'lively';
  for (let i = 0; i < 60 * 24; i += 1) at.tick();
  at.life.shore([[100, 200]], true);
  for (const pet of at.life.pets.values()) if (!pet.home) assert.ok(pet.x >= 100 && pet.x <= 200, `${pet.id} 还在 ${pet.x}`);
  // 挤到一块了就各回各的位置；没挤着的不动
  for (const pet of [at.crab, at.seals[0]]) Object.assign(pet, { node: 'N', seg: null, home: false, x: 150 });
  at.life.spread(new Map([['me', 210], ['s0', 95]]));
  assert.deepEqual([at.crab.x, at.seals[0].x], [210, 95]);
  at.crab.home = false;
  at.crab.x = 220;
  at.life.spread(new Map([['me', 210], ['s0', 95]]));
  assert.equal(at.crab.x, 220);
});

test('突然变宽变窄：留下的几只马上排开，不叠在一起，之后也不滑到别人身上；放不下的当场就走', () => {
  /** 三套各摆一份：wide 是能走动的地方有多宽，返回 { life, all, put(wide, 留几只), tick } */
  const worlds = {
    启明: (seed) => { const at = pond({ seals: 3, seed, me: seed % 2 ? 'busy' : 'idle', bays: [[62, 240], [400, 1000]] }); return { ...at, life: at.life, tick: () => at.tick(), all: [at.crab, ...at.seals], bays: (wide) => [...(wide > 420 ? [[62, 62 + wide * 0.2]] : []), [200 + wide * 0.2, 200 + wide * 0.9]] }; },
    子午: (seed) => { const at = rule({ long: 980, others: 3, seed, me: seed % 2 ? 'busy' : 'idle' }); return { life: at.life, tick: () => at.tick(), all: at.all, bays: (wide) => [[22, wide - 30]], notch: (wide) => ({ at: 0, gap: Math.max(1, Math.round(NOTCH / (wide / 100))) * wide / 100 }) }; },
    远山: (seed) => { const at = hill({ wide: 1000, others: 3, seed, me: seed % 2 ? 'busy' : 'idle' }); return { life: at.life, tick: () => at.tick(), all: at.all, bays: (wide) => [[-60, wide - 150]] }; },
  };
  const out = (pet) => pet.node !== 'off' && pet.node !== 'U' && pet.node !== 'A' && !pet.seg?.gap && !(pet.lift > 0.7 * pet.px);
  for (const [name_, make] of Object.entries(worlds)) for (let seed = 1; seed <= 24; seed += 1) for (const [wide, keep] of [[1300, 4], [620, 4], [420, 2]]) {
    const at = make(seed);
    for (let i = 0; i < (14 + (seed * 1.7) % 22) * 24; i += 1) at.tick();
    const stays = at.all.slice(0, keep);
    const bays = at.bays(wide);
    const [lo, hi] = bays.at(-1);
    at.life.shore(bays, true, at.notch?.(wide) ?? null);
    at.life.spread(new Map(stays.map((pet, i) => [pet.id, i ? lo + (i - 1) * 105 : hi])));
    for (const pet of at.all.slice(keep)) { pet.want = 'leave'; pet.gone = true; at.life.hurry(pet, at.life.last); }
    for (let i = 0; i < 8 * 24; i += 1) {
      at.tick();
      const seen = [...at.life.pets.values()].filter(out);
      assert.ok(at.life.pets.size === keep, `${name_} 变到 ${wide}：放不下的那只还在`);
      for (const a of seen) for (const b of seen) if (a.id < b.id) assert.ok(Math.abs(a.x - b.x) >= (a.half + b.half - 18) * 0.75, `${name_} 第 ${seed} 回变到 ${wide}，${(i / 24).toFixed(1)} 秒后：${a.id} 在 ${a.x.toFixed(0)}（${name(a)}），${b.id} 在 ${b.x.toFixed(0)}（${name(b)}）`);
    }
  }
});

/** 三套各摆一份，范围有宽有窄两种，窗口是同一个：[左头放宽的, 平常的]。 */
const SPANS = {
  启明: { make: (seed) => { const at = pond({ seals: 0, seed, me: seed % 2 ? 'busy' : 'idle', bays: [[400, 900]] }); return { life: at.life, tick: at.tick, me: at.crab, want: at.want, add: (id, x) => at.add(id, 'seal', 'busy', x) }; }, wide: [[62, 240], [400, 900]], snug: [[400, 900]] },
  子午: { make: (seed) => { const at = rule({ long: 980, others: 0, seed, me: seed % 2 ? 'busy' : 'idle' }); return { life: at.life, tick: at.tick, me: at.me, want: at.want, notch: at.life.notch, add: (id, x) => at.join(id, 'busy', x, false) }; }, wide: [[22, 958]], snug: [[22, 950]] }, // 批准卡片弹出来，尺子长 8 像素
  远山: { make: (seed) => { const at = hill({ wide: 1000, others: 0, seed, me: seed % 2 ? 'busy' : 'idle' }); return { life: at.life, tick: at.tick, me: at.me, want: at.want, add: (id, x) => at.join(id, 'busy', x, false) }; }, wide: [[-60, 850]], snug: [[260, 850]] },
};
const spotOf = ({ x, y, lift, node, seg }) => JSON.stringify([x, y, lift, node, seg?.clip, seg?.part]);

test('窗口没变，只是旁边来了一只、走光了：谁都不挪，手上这一下和没变过时逐拍一样；在外面的自己走回来', () => {
  const back = [];
  for (const [name_, { make, wide, snug }] of Object.entries(SPANS)) for (const [from, to] of [[snug, wide], [wide, snug]]) for (let seed = 1; seed <= 40; seed += 1) {
    const set = () => { const at = make(seed); at.life.land = null; at.life.shore(from, true, at.notch ?? null, '同一个窗口'); at.life.spread(new Map([['me', snug.at(-1)[1] - 30]])); at.life.shore(from, true, at.notch ?? null, '同一个窗口'); for (let i = 0; i < (10 + (seed * 1.9) % 40) * 24; i += 1) at.tick(); return at; };
    const [at, same] = [set(), set()]; // 同一个种子过两遍，一局变范围，一局不变
    assert.equal(spotOf(at.me), spotOf(same.me));
    const before = spotOf(at.me);
    assert.equal(at.life.shore(to, true, at.notch ?? null, '同一个窗口'), false, '窗口没变，不用重新排开');
    assert.equal(spotOf(at.me), before, `${name_} 第 ${seed} 回：范围一变就挪了`);
    // 手上这一段照样演完
    const seg = same.me.seg;
    for (let i = 0; i < 72 && same.me.seg === seg; i += 1) { at.tick(); same.tick(); if (same.me.seg === seg) assert.equal(spotOf(at.me), spotOf(same.me), `${name_} 第 ${seed} 回，第 ${i} 拍断了`); }
    // 之后都在范围里；在外面的自己走回来，一步一步的，不瞬移
    const inside = (x) => to.some(([a, b]) => x >= a - 14 && x <= b + 14);
    let home = inside(at.me.x) ? 0 : null;
    const out = home === null;
    let last = at.me.x;
    for (let i = 0; i < 30 * 24; i += 1) {
      at.tick();
      if (!under(at.me) && !at.me.seg?.gap) { assert.ok(Math.abs(at.me.x - last) < 34, `${name_} 第 ${seed} 回：从 ${last.toFixed(0)} 跳到 ${at.me.x.toFixed(0)}（${name(at.me)}）`); if (home === null && inside(at.me.x)) home = i / 24; else if (home !== null && home > 0) assert.ok(inside(at.me.x), `${name_} 第 ${seed} 回：回来了又跑出去，在 ${at.me.x.toFixed(0)}`); }
      last = at.me.x;
    }
    if (out) { assert.ok(home !== null, `${name_} 第 ${seed} 回：30 秒都没走回来，在 ${at.me.x.toFixed(0)}（${name(at.me)}）`); back.push(home); }
  }
  assert.ok(back.length > 6, `只试到 ${back.length} 回人在外面`);
});

test('范围收窄的那一刻，正在退场的照样演完，不当场消失；窗口真变了还是照老规矩', () => {
  for (const [name_, { make, wide, snug }] of Object.entries(SPANS)) {
    const at = make(3);
    at.life.shore(wide, true, at.notch ?? null, '一');
    const pet = at.add('s0', snug.at(-1)[0] + 20);
    for (let i = 0; i < 6 * 24; i += 1) at.tick();
    Object.assign(pet, { want: 'leave', gone: true });
    at.life.hurry(pet, at.life.last);
    at.tick();
    assert.ok(at.life.pets.has('s0'), `${name_}：一叫它走就没了`);
    at.life.shore(snug, true, at.notch ?? null, '一');
    at.tick();
    assert.ok(at.life.pets.has('s0'), `${name_}：范围一变，正在退场的当场没了`);
    assert.equal(at.life.shore(snug.map(([a, b]) => [a, b - 200]), true, at.notch ?? null, '二'), true);
    assert.ok(!at.life.pets.has('s0'), `${name_}：窗口真变窄了，退场的该当场拿掉`);
  }
});

// ── 猫头鹰：住在尺子上 ──
const NOTCH = 1.24 * 25; // 画出来的一跳有多远

/** 一把尺子：从 0 到 long，每 gap 一道落脚的刻度。others 是别的在忙的几只。 */
function rule({ long = 622, others = 2, seed = 1, me = 'idle', slow = 0 } = {}) {
  const at = pond({ seals: 0, seed, slow, bays: [[22, long - 30]] });
  at.life.pets.clear();
  const gap = Math.max(1, Math.round(NOTCH / (long / 100))) * long / 100;
  Object.assign(at, { gap, bay: [22, long - 30] });
  at.life.shore([at.bay], true, { at: 0, gap });
  const add = (id, want, x, self) => { const pet = at.life.add({ id, x, y: 0 }, KIND.owl, 0, at.now); Object.assign(pet, { want, stay: self, self }); at.life.settle(pet, x); return pet; };
  at.me = add('me', me, long - 81, true);
  at.others = Array.from({ length: others }, (_, i) => add(`o${i}`, 'busy', 80 + i * Math.min(134, (long - 270) / Math.max(1, others - 1)), false));
  at.all = [at.me, ...at.others];
  at.join = add;
  return at;
}
const high = (pet) => pet.lift > 0.7 * pet.px;

test('猫头鹰：不出尺子、不撞；从别人头顶过时底下的缩着脖子，天上只有一只', () => {
  let over = 0;
  for (const one of [{ others: 2, me: 'busy' }, { others: 2, me: 'idle', slow: 2 }, { others: 3, me: 'busy', slow: 1 }, { others: 3, me: 'idle', long: 900 }, { others: 2, me: 'busy', long: 366 }, { others: 0, me: 'busy', long: 250 }]) {
    const at = rule({ ...one, seed: 21 });
    const last = new Map();
    for (let i = 0; i < 300 * 24; i += 1) {
      at.tick();
      for (const pet of at.all) {
        const was = last.get(pet.id);
        assert.notEqual(pet.node, 'W', '没在等人，却举了灯');
        if (!high(pet)) assert.ok(pet.x >= at.bay[0] - 4 && pet.x <= at.bay[1] + 4, `${pet.id} 走到了 ${pet.x.toFixed(0)}（${name(pet)}），尺子 ${at.bay}`);
        if (was !== undefined) assert.ok(Math.abs(pet.x - was) < 14, `${pet.id} 从 ${was.toFixed(0)} 跳到 ${pet.x.toFixed(0)}（${name(pet)}）`);
        last.set(pet.id, pet.x);
      }
      const flying = at.all.filter(high);
      assert.ok(flying.length < 2, '天上有两只');
      for (const a of at.all) for (const b of at.all) {
        if (a === b || high(b)) continue;
        if (!high(a)) { if (a.id < b.id) assert.ok(Math.abs(a.x - b.x) >= a.half + b.half - 18, `${a.id} 在 ${a.x.toFixed(0)}（${name(a)}），${b.id} 在 ${b.x.toFixed(0)}（${name(b)}）`); } else if (Math.abs(a.x - b.x) < 34) { over += 1; assert.ok(b.node === 'D' || b.seg?.clip === 'duck' || b.node === 'Z', `${a.id} 从 ${b.id} 头顶过，它却在 ${name(b)}`); }
      }
    }
  }
  assert.ok(over > 20, '没从谁头顶飞过，等于没试到');
});

test('猫头鹰：说好要飞的临时不飞了，底下的不白缩着', () => {
  let tried = 0;
  for (let seed = 0; seed < 30; seed += 1) {
    const at = rule({ seed, others: 2, me: 'busy' });
    for (let i = 0; i < 90 * 24 && !at.all.some((pet) => pet.bow); i += 1) at.tick();
    const low = at.all.find((pet) => pet.bow);
    if (!low) continue;
    tried += 1;
    at.life.stay(at.life.pets.get(low.bow.by)); // 窗口大小变了，手上的安排都作废
    if (at.life.pets.get(low.bow.by).seg?.clip === 'fly') continue;
    for (let i = 0; i < 1.4 * 24; i += 1) at.tick();
    assert.ok(!low.bow || at.all.some((pet) => pet.node === 'A' || pet.seg?.clip === 'fly' || pet.todo.some((step) => step.clip === 'fly')), `第 ${seed} 回还缩着`);
  }
  assert.ok(tried > 10, `只试到 ${tried} 回`);
});

test('猫头鹰：站定的时候爪子都在刻度上', () => {
  const at = rule({ seed: 8, me: 'busy' });
  let seen = 0;
  for (let i = 0; i < 240 * 24; i += 1) {
    at.tick();
    for (const pet of at.all) {
      if (!pet.seg?.loop || pet.seg.go || !['N', 'B', 'S', 'D'].includes(pet.node)) continue;
      const off = Math.abs(pet.x / at.gap - Math.round(pet.x / at.gap)) * at.gap;
      assert.ok(off < 0.6, `${pet.id} 站在 ${pet.x.toFixed(1)}，离刻度 ${off.toFixed(1)}`);
      seen += 1;
    }
  }
  assert.ok(seen > 1000);
});

test('猫头鹰：正跳着、正飞着变成等你，一秒左右就举着灯站稳，不落在别人身上', () => {
  const took = [];
  const doing = new Set();
  for (let seed = 0; seed < 160; seed += 1) {
    const at = rule({ seed, others: seed % 4, me: seed % 2 ? 'busy' : 'idle' });
    const pet = at.all[seed % at.all.length];
    for (let i = 0; i < (3 + (seed * 1.37) % 70) * 24; i += 1) at.tick();
    if (seed % 3 === 0) for (let i = 0; i < 60 * 24 && !(pet.node === 'A' || pet.seg?.clip === 'fly'); i += 1) at.tick(); // 三回里有一回专等它飞起来
    if (pet.node === 'off') continue;
    const was = name(pet);
    doing.add(was);
    at.want(pet, 'waiting');
    let secs = 0;
    while (pet.node !== 'W' && secs < 4) { at.tick(1 / 60); secs += 1 / 60; }
    took.push([secs, was]);
    const { x } = pet;
    for (let i = 0; i < 120; i += 1) { at.tick(); assert.equal(pet.x, x); assert.equal(pet.node, 'W'); }
    for (const mate of at.all) if (mate !== pet && !high(mate)) assert.ok(Math.abs(mate.x - x) >= 50, `${was}：举着灯落在 ${x.toFixed(0)}，${mate.id} 在 ${mate.x.toFixed(0)}（${name(mate)}）`);
  }
  took.sort((a, b) => b[0] - a[0]);
  assert.ok(took[took.length >> 1][0] < 1, `一半的时候要 ${took[took.length >> 1][0].toFixed(2)} 秒`);
  assert.ok(took[0][0] < 1.4, `最慢 ${took[0][0].toFixed(2)} 秒，当时在 ${took[0][1]}`);
  assert.ok([...doing].some((item) => /^fly\.(flap|glide)/.test(item)) && doing.size > 14, `只试到 ${[...doing]}`);
});

test('猫头鹰：鼠标靠近就停下来看过来；平时换着做事，几只不同步', () => {
  for (let seed = 0; seed < 40; seed += 1) {
    const at = rule({ seed, others: 1, me: seed % 2 ? 'busy' : 'idle' });
    for (let i = 0; i < (4 + (seed * 2.3) % 50) * 24; i += 1) at.tick();
    const pet = seed % 3 ? at.me : at.others[0];
    if (pet.seg?.clip === 'fly' || pet.node === 'off') continue;
    const { x } = pet;
    at.life.point({ x: x + 30, y: -30 });
    for (let i = 0; i < 1.6 * 24; i += 1) at.tick();
    assert.ok(Math.abs(pet.x - x) < 36, `${name(pet)}：又走出去 ${(pet.x - x).toFixed(0)}`);
    for (let i = 0; i < 1.5 * 24; i += 1) { at.tick(); at.life.point({ x: pet.x + 30, y: -30 }); }
    assert.ok(pet.node === 'H' || pet.seg?.clip === 'hi' || pet.seg?.clip === 'nap' || pet.node === 'S', `鼠标来了，它在 ${name(pet)}`);
    assert.equal(pet.dir, 1, '脸没朝着鼠标');
  }
  const at = rule({ seed: 5, others: 2 });
  const did = [[], [], []];
  for (let i = 0; i < 240 * 24; i += 1) { at.tick(); at.all.forEach((pet, j) => { const now = name(pet); if (did[j].at(-1) !== now) did[j].push(now); }); }
  assert.ok(new Set(did[0]).size >= 16, `四分钟只做了 ${[...new Set(did[0])]}`);
  assert.notDeepEqual(did[1].slice(0, 30), did[2].slice(0, 30));
});

// ── 墨兔：住在山脊上 ──
/** 一道山脊，和真皮肤同一条。wide 是输入框多宽，左边还有一段空山坡。 */
function hill({ wide = 706, others = 2, seed = 1, me = 'idle', slow = 0 } = {}) {
  const at = pond({ seals: 0, seed, slow, bays: [[-60, wide - 150]] });
  at.life.pets.clear();
  at.ridge = (x) => mainRidge({ left: 0, wide, base: 100, k: 1 }, x) + 1.5;
  Object.assign(at.life, { ground: at.ridge, sun: -1 });
  const add = (id, want, x, self) => { const pet = at.life.add({ id, x, y: at.ridge(x) }, KIND.rabbit, 0, at.now); Object.assign(pet, { want, stay: self, self }); at.life.settle(pet, x); return pet; };
  at.me = add('me', me, wide - 180, true);
  at.others = Array.from({ length: others }, (_, i) => add(`o${i}`, 'busy', 60 + i * 110, false));
  at.all = [at.me, ...at.others];
  at.join = add;
  return at;
}
const gone = (pet) => pet.node === 'U' || Boolean(pet.seg?.gap) || pet.lift > 0.6 * pet.px;

test('墨兔：不出山脊、不撞；脚一直踩在山脊上，跳起来时不钻进山里', () => {
  for (const one of [{ others: 2, me: 'busy' }, { others: 2, me: 'idle', slow: 2 }, { others: 3, me: 'busy', slow: 1 }, { others: 3, me: 'idle', wide: 1000 }, { others: 1, me: 'busy', wide: 430 }]) {
    const at = hill({ ...one, seed: 31 });
    const [lo, hi] = at.bays[0];
    for (let i = 0; i < 300 * 24; i += 1) {
      const shows = at.tick();
      for (const pet of at.all) {
        assert.notEqual(pet.node, 'W', '没在等人，却提了灯笼');
        if (gone(pet)) continue;
        assert.ok(pet.x >= lo - 4 && pet.x <= hi + 4, `${pet.id} 跑到了 ${pet.x.toFixed(0)}（${name(pet)}），山脊 ${lo}–${hi}`);
      }
      for (const show of shows) {
        if (show.drop || show.ghost) continue;
        const under_ = show.y - at.ridge(show.x);
        if (show.c.m.hop) assert.ok(under_ < 0.01, `${name(show.pet)}：脚陷进山里 ${under_.toFixed(1)}`);
        else assert.ok(Math.abs(under_) < 0.01, `${name(show.pet)}：脚离开山脊 ${under_.toFixed(1)}`);
      }
      const seen = at.all.filter((pet) => !gone(pet) && pet.node !== 'off');
      for (const a of seen) for (const b of seen) if (a.id < b.id) assert.ok(Math.abs(a.x - b.x) >= a.half + b.half - 20, `${a.id} 在 ${a.x.toFixed(0)}（${name(a)}），${b.id} 在 ${b.x.toFixed(0)}（${name(b)}）`);
    }
  }
});

test('墨兔：上坡小步、下坡大步；采了草总要回到石臼跟前', () => {
  const at = hill({ others: 0, me: 'busy', seed: 5 });
  const steps = { up: [], down: [] };
  let last = null;
  let away = null;
  let trips = 0;
  for (let i = 0; i < 500 * 24; i += 1) {
    at.tick();
    const { seg } = at.me;
    if (seg === last) continue;
    if (last?.clip === 'hop' && last.x1 !== undefined) {
      const far = Math.abs(last.x1 - last.x0);
      const rise = (at.ridge(last.x0) - at.ridge(last.x1)) / far;
      if (rise > 0.12) steps.up.push(far); else if (rise < -0.12) steps.down.push(far);
    }
    if (seg?.clip === 'pick') away = at.me.keeps;
    if (seg?.clip === 'stow') { assert.ok(Math.abs(at.me.x - away) < 5, `石臼在 ${away}，它在 ${at.me.x}`); trips += 1; }
    last = seg;
  }
  const mean = (list) => list.reduce((a, b) => a + b, 0) / list.length;
  assert.ok(steps.up.length > 8 && steps.down.length > 8, `上坡 ${steps.up.length} 步，下坡 ${steps.down.length} 步`);
  assert.ok(mean(steps.down) > mean(steps.up) * 1.25, `上坡一步 ${mean(steps.up).toFixed(0)}，下坡 ${mean(steps.down).toFixed(0)}`);
  assert.ok(trips > 5, `只采了 ${trips} 趟`);
});

test('墨兔：不管在蹦、在采草，还是化成了一滴墨，变成等你以后一秒多就提着灯笼站稳', () => {
  const took = [];
  const doing = new Set();
  for (let seed = 0; seed < 160; seed += 1) {
    const at = hill({ seed, others: seed % 4, me: seed % 2 ? 'busy' : 'idle' });
    const pet = at.all[seed % at.all.length];
    for (let i = 0; i < (3 + (seed * 1.37) % 70) * 24; i += 1) at.tick();
    if (seed % 4 === 0) for (let i = 0; i < 90 * 24 && !pet.seg?.gap; i += 1) at.tick();
    if (pet.node === 'off') continue;
    const was = name(pet);
    doing.add(was);
    at.want(pet, 'waiting');
    let secs = 0;
    while (pet.node !== 'W' && secs < 4) { at.tick(1 / 60); secs += 1 / 60; }
    took.push([secs, was]);
    const { x } = pet;
    for (let i = 0; i < 120; i += 1) { at.tick(); assert.equal(pet.x, x); assert.equal(pet.node, 'W'); }
    for (const mate of at.all) if (mate !== pet && !gone(mate) && mate.node !== 'off') assert.ok(Math.abs(mate.x - x) >= 56, `${was}：提着灯落在 ${x.toFixed(0)}，${mate.id} 在 ${mate.x.toFixed(0)}（${name(mate)}）`);
  }
  took.sort((a, b) => b[0] - a[0]);
  assert.ok(took[took.length >> 1][0] < 1.05, `一半的时候要 ${took[took.length >> 1][0].toFixed(2)} 秒`);
  assert.ok(took[0][0] < 1.5, `最慢 ${took[0][0].toFixed(2)} 秒，当时在 ${took[0][1]}`);
  assert.ok(doing.has('水下') && doing.size > 14, `只试到 ${[...doing]}`);
});

test('墨兔：鼠标靠近就停下来看过来；平时换着做事，几只不同步', () => {
  for (let seed = 0; seed < 40; seed += 1) {
    const at = hill({ seed, others: 1, me: seed % 2 ? 'busy' : 'idle' });
    for (let i = 0; i < (4 + (seed * 2.3) % 50) * 24; i += 1) at.tick();
    const pet = seed % 3 ? at.me : at.others[0];
    if (gone(pet) || pet.node === 'off' || pet.seg?.clip === 'melt') continue;
    const { x } = pet;
    at.life.point({ x: x + 30, y: pet.y - 30 });
    for (let i = 0; i < 1.6 * 24; i += 1) at.tick();
    assert.ok(Math.abs(pet.x - x) < 44, `${name(pet)}：又跑出去 ${(pet.x - x).toFixed(0)}`);
    for (let i = 0; i < 2 * 24; i += 1) { at.tick(); at.life.point({ x: pet.x + 30, y: pet.y - 30 }); }
    assert.ok(pet.node === 'H' || ['hi', 'nap', 'turn'].includes(pet.seg?.clip), `鼠标来了，它在 ${name(pet)}`);
  }
  const at = hill({ seed: 5, others: 2 });
  const did = [[], [], []];
  for (let i = 0; i < 240 * 24; i += 1) { at.tick(); at.all.forEach((pet, j) => { const now = name(pet); if (did[j].at(-1) !== now) did[j].push(now); }); }
  assert.ok(new Set(did[0]).size >= 15, `四分钟只做了 ${[...new Set(did[0])]}`);
  assert.notDeepEqual(did[1].slice(0, 30), did[2].slice(0, 30));
});

// ── 什么时候画 ──
/** 不画，只推钟，看它挑哪些时刻画。beats 是踩不踩整拍；acts 是 [[第几秒, (stage) => …], …]，到点做一下。 */
function reel({ skin, list, bays = null, notch = null, beats, secs = 40, acts = [], onpaint, ...more }) {
  let now = 1000;
  let due = null;
  const jobs = [];
  const kept = Object.fromEntries(['performance', 'requestAnimationFrame', 'cancelAnimationFrame', 'setTimeout', 'clearTimeout', 'document', 'VideoDecoder', 'matchMedia'].map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)]));
  const put = (name, value) => Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
  put('performance', { now: () => now });
  put('requestAnimationFrame', (fn) => jobs.push({ at: now, fn }));
  put('cancelAnimationFrame', () => {});
  put('setTimeout', (fn, ms) => { const job = { at: now + ms, fn }; jobs.push(job); return job; });
  put('clearTimeout', (job) => { if (jobs.includes(job)) jobs.splice(jobs.indexOf(job), 1); });
  put('document', { hidden: false, addEventListener() {}, removeEventListener() {} });
  put('VideoDecoder', class {});
  put('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
  const drawn = [];
  try {
    const gl = new Proxy({}, { get: (_, name) => (name === 'getProgramParameter' ? (_program, what) => (what === 'ACTIVE_UNIFORMS' ? 0 : true) : /^[A-Z_0-9]+$/.test(String(name)) ? name : () => true) });
    const host = beats && { time: () => Math.floor((now + 6) / BEAT_MS) * BEAT_MS, wake: (from, fps) => { const gap = 1000 / fps; due = Math.max(Math.floor((now + 6) / gap) + 1, Math.ceil((from - 1) / gap)) * gap; return true; } };
    const films = { qiming: { seal: FILMS.seal, crab: FILMS.crab }, ziwu: { owl: FILMS.owl }, yuanshan: { rabbit: FILMS.rabbit } }[skin];
    const stage = Companions.mount({ clientWidth: 600, clientHeight: 176, width: 600, height: 176, getContext: () => gl, addEventListener() {}, removeEventListener() {} }, { ...host, habits, seed: 3, assets: Object.fromEntries(Object.entries(films).map(([who, clips]) => [who, { clips, ppu: 1 }])) });
    const clips = new Map();
    stage.clip = (name, who) => { const m = films[who]?.[name]; if (!m) return null; const key = `${who}/${name}`; if (!clips.has(key)) { clips.set(key, { key, m, name, ppu: 1 }); stage.clips.set(key, clips.get(key)); } return clips.get(key); };
    stage.paint = (shows) => { drawn.push(now); onpaint?.(stage, shows, now); };
    stage.update({ skin, motion: 'lively', bays, notch, list, ...more });
    const todo = [...acts];
    for (const start = now, end = now + secs * 1000; now < end; now += 1000 / 360) {
      while (todo.length && now - start >= todo[0][0] * 1000) todo.shift()[1](stage, now);
      for (const job of jobs.filter((item) => item.at <= now)) { jobs.splice(jobs.indexOf(job), 1); job.fn(now); }
      if (due !== null && due - now <= 6) { due = null; stage.frame(); }
    }
    stage.destroy();
  } finally { for (const [name, old] of Object.entries(kept)) if (old) Object.defineProperty(globalThis, name, old); else delete globalThis[name]; }
  const gaps = drawn.slice(1).map((at, i) => at - drawn[i]);
  return { rate: drawn.length / secs, longest: Math.max(...gaps.slice(5)) };
}

test('画布往左铺开、又收回来：当场照新的地方再画一张，每只在屏幕上的位置不变，鼠标也对得上', () => {
  const me = { id: 'me', self: true, y: 100 };
  for (const skin of ['yuanshan', 'qiming']) {
    const list = [{ ...me, kind: 'claude', state: 'busy', x: 700 }, { id: 'a', state: 'busy', x: 420, y: 100 }];
    const put = (stage, origin, bays) => stage.update({ skin, motion: 'lively', origin, land: '同一个窗口', bays, list });
    const wide = [[40, 800]];
    const snug = [[380, 800]];
    let last = null;
    let checked = 0;
    const move = (origin, bays) => (stage, now) => {
      const at = [...stage.pets].map(([id, pet]) => [id, pet.x + stage.origin]); // 画布左边加上在画布里的位置，就是在屏幕上的
      const drawn = last;
      last = null;
      put(stage, origin, bays);
      assert.ok(last, '画布挪了，没有当场再画');
      assert.equal(last.now, now);
      assert.equal(last.origin, origin, '画的时候还用着旧的左边');
      assert.deepEqual(last.xs, drawn.xs, '同一张画，人却换了地方');
      assert.deepEqual([...stage.pets].map(([id, pet]) => [id, pet.x + stage.origin]), at, '在屏幕上挪了');
      stage.point(500 - origin, 80); // 鼠标没动，只是画布左边变了
      assert.equal(stage.life.mouse.x, 500);
      stage.point(null);
      checked += 1;
    };
    reel({ skin, list, bays: snug, origin: 300, land: '同一个窗口', beats: true, secs: 26, onpaint: (stage, shows, now) => { last = { origin: stage.origin, xs: shows.map((show) => show.x), now }; }, acts: [[9.3, move(0, wide)], [15.1, move(300, snug)], [19.7, move(0, wide)], [23.2, move(300, snug)]] });
    assert.equal(checked, 4);
  }
});

test('踩上整拍以后，画得和自己定时差不多勤：不多要，喘气的时候也不会慢下来', () => {
  const me = { id: 'me', self: true, kind: 'claude', y: 100 };
  for (const [name, one] of Object.entries({
    螃蟹歇着: { skin: 'qiming', list: [{ ...me, state: 'idle', x: 400 }] },
    螃蟹到处走: { skin: 'qiming', bays: [[60, 500]], list: [{ ...me, state: 'idle', x: 400 }] },
    三只都忙: { skin: 'qiming', bays: [[60, 500]], list: [{ ...me, state: 'busy', x: 460 }, { id: 'a', state: 'busy', x: 100, y: 100 }, { id: 'b', state: 'busy', x: 240, y: 100 }] },
    猫头鹰忙: { skin: 'ziwu', list: [{ ...me, state: 'busy', x: 400 }] },
    猫头鹰到处走: { skin: 'ziwu', bays: [[22, 560]], notch: { at: 0, gap: 31 }, list: [{ ...me, state: 'busy', x: 500 }, { id: 'a', state: 'busy', x: 100, y: 100 }] },
    墨兔到处跑: { skin: 'yuanshan', bays: [[22, 560]], list: [{ ...me, state: 'busy', x: 500 }, { id: 'a', state: 'busy', x: 100, y: 100 }] },
  })) {
    const [was, now] = [reel({ ...one, beats: false }), reel({ ...one, beats: true })];
    assert.ok(now.rate < was.rate * 1.25 && now.rate > was.rate * 0.85, `${name}：原来每秒 ${was.rate.toFixed(1)} 张，现在 ${now.rate.toFixed(1)}`);
    assert.ok(now.longest < was.longest + 1000 / 12 + 2, // 慢动作落在十二步的格子上，最多晚一格
      `${name}：最长隔了 ${now.longest.toFixed(0)} 毫秒，原来 ${was.longest.toFixed(0)}`);
    if (process.env.SHOW) console.log(name, was, now);
  }
});

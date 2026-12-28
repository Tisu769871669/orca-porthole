// 由 tools/companions.py 从 companions/habits.owl.js 生成，别直接改。
import { CompanionRoam } from './roam.js';
import { CompanionLife } from './life.js';
/* 子午的黄铜小猫头鹰的习性。它住在尺子上，站的地方都落在刻度上。处境另外还有：
     S 侧着身（朝 p.dir） · P 低头读刻度 · A 在半空 · D 缩着脖子，让别人从头顶过 · H 侧着身看着鼠标
   N、W、B、Z、D 是正面，不能照镜子，所以转身、落地直接举灯左右各有一份。 */
export const owl = (function (G) {
'use strict';
const { free, trip } = CompanionRoam;
const { seg } = CompanionLife;
const NOTCH = 1.24, UP = 2.24, MID = 4, SINK = 3.7, DOWN = 2.09, PERCH = 2;   // 一格、起飞、半空一段、压低、落地、落地举灯，各走多远（模型单位）
const LEAD = { N: .45, S: .85, P: 1.15, B: .85 };   // 从手上的事到缩好脖子，要多少秒。正转着身、正跳着的，先得做完那一下
const lead = p => /^(turn|hop|about)$/.test(p.seg?.clip) ? 1.15 : LEAD[p.node] ?? 1.15;
const ways = {
  roads: [
    ['N', 'S', seg('turn', '*')], ['S', 'N', seg('turn', '*', { rev: true }), { rate: 2 }], ['S', 'P', seg('pace', 'in')], ['P', 'S', seg('pace', 'in', { rev: true }), { rate: 2 }],
    ['S', 'H', seg('hi', 'in')], ['H', 'S', seg('hi', 'in', { rev: true }), { rate: 2 }], ['N', 'Z', seg('nap', 'in')], ['Z', 'N', seg('nap', 'out'), { from: 6, upto: 14, rate: 1.9 }],
    ['N', 'D', seg('duck', 'in')], ['D', 'N', seg('duck', '*'), { upto: 5, rate: 2 }], ['A', 'S', seg('fly', 'down'), { rate: 1.15 }], ['A', 'W', seg('perch', '*'), { rate: 1.12 }]],
  cuts: {
    'busy/loop': [[0, 1, 'B']], 'busy/in': [[0, .3, 'N'], [.7, 1, 'B']], 'idle/': [[0, 1, 'N']], 'turn/': [[0, .3, 'N'], [.66, 1, 'S']], 'side/': [[0, 1, 'S']], 'hop/all': [[0, .17, 'S'], [.6, 1, 'S']], 'hop/low': [[0, .1, 'S'], [.65, 1, 'S']], 'hop/big': [[0, .16, 'S'], [.58, 1, 'S']],
    'fly/up': [[0, .32, 'S'], [.82, 1, 'A']], 'fly/flap': [[0, 1, 'A']], 'fly/glide': [[0, 1, 'A']], 'fly/sink': [[0, 1, 'A']], 'fly/down': [[.42, 1, 'S']], 'perch/': [[.95, 1, 'W']],
    'pace/in': [[0, .4, 'S'], [.6, 1, 'P']], 'pace/': [[0, 1, 'P']], 'about/': [[0, .15, 'P']], 'focus/': [[0, .12, 'S'], [.12, .82, 'P'], [.82, 1, 'S']], 'wipe/': [[0, 1, 'N']], 'listen/': [[0, 1, 'N']], 'tap/': [[0, 1, 'N']],
    'nap/in': [[0, .7, 'N'], [.9, 1, 'Z']], 'nap/loop': [[0, 1, 'Z']], 'nap/flick': [[0, 1, 'Z']], 'nap/out': [[0, .15, 'Z'], [.5, 1, 'N']], 'duck/in': [[0, .4, 'N'], [.6, 1, 'D']], 'duck/loop': [[0, 1, 'D']], 'duck/R': [[.25, 1, 'N']], 'duck/L': [[.25, 1, 'N']],
    'hi/in': [[0, .4, 'S'], [.6, 1, 'H']], 'hi/': [[0, 1, 'H']], 'enter/': [[.86, 1, 'N']], 'leave/': [[0, .25, 'N']], 'done/': [[.72, 1, 'N']] },
  walks: ['hop', 'fly', 'read', 'back', 'dash'], at: ['N', 'B', 'Z', 'S', 'P', 'H', 'D'], ready: ['turn', 'perch'], turns: true, grips: true, brisk: 13.6,      // 一秒十三四格以内的动作不单独多要帧，和尺上的光踩同一拍
 
  rests: { S: seg('side', 'breath'), P: seg('pace', 'in', { from: 3, hold: .1 }), H: seg('hi', 'keep'), D: seg('duck', 'loop') },
  /* 鼠标来了、有人要从头顶过：除了睡醒那一下，手上的都能放下 */
  easy: s => !(s.clip === 'nap' && s.part === 'out'),
  /* 旁边有别人时，正在看的那只留在右边大半截，最右头也留给它 */
  lane(p) {
    const [lo, hi] = this.bays[this.bays.length - 1], n = this.pets.size; if (n < 2) return this.bays;
    return p.self ? [[Math.min(p.x, lo + .38 * (hi - lo)), hi]] : [[lo, Math.max(lo, p.x, hi - 3.2 * p.px)]];
  },
  /* 半路改了主意还在天上：往前找一处空的格子落下去。要举灯就直接举着灯落 */
  next(p) {
    if (p.node !== 'A' || p.todo.length && !p.hot && this.free(p)) return;
    const lamp = p.want === 'waiting', way = lamp ? PERCH : DOWN, want = p.x + p.dir * way * p.px; let to = null;
    for (const [a, b] of free(p, this.others(p), this.bays)) for (const x of [Math.min(b, Math.max(a, want))]) if (to === null || cost(x) < cost(to)) to = x;
    function cost(x) { const d = (x - p.x) * p.dir; return Math.abs(x - want) + (d < 6 ? 400 - d : 0); }      // 别倒着飞
    to = this.grip(to ?? want); this.claim(p, { to }, true); const k = (to - p.x) * p.dir / (way * p.px), rise = 'on'; p.waits = 0;      // rise: 'on' 是从现在的高度接着往下落
    return lamp ? seg('perch', p.dir < 0 ? 'L' : 'R', { to: 'W', k, rise, rate: 1.12 }) : seg('fly', 'down', { to: 'S', k, rise, rate: p.near ? 1.2 : 1 });
  },
  /* 掉头。低着头读刻度时不用直起身，原地转过去 */
  face(p, dir) { return p.dir === dir ? [] : p.node === 'P' ? [seg('about', p.dir > 0 ? 'R' : 'L', { to: 'P' }), { run: () => { p.dir = dir; } }] : [{ at: 'N' }, { run: () => { p.dir = dir; } }]; },
  greet(p, now, busy, fresh) {
    if (p.node === 'Z') return [{ at: 'N' }]; const keep = { at: 'H', ...seg('hi', 'keep', { to: 'H', loop: true }) };
    return [...(p.node === 'P' ? [{ at: 'S' }] : []), { run: () => { p.todo.unshift(...ways.face(p, p.near)); } }, { at: 'H' }, { run: () => { p.met = now; } }, ...(fresh ? [seg('hi', 'hi', { to: 'H' })] : []), keep, keep];
  },
  /* 缩着脖子等它过去；一过去马上探起来，眼睛追着它走 */
  duck(p, now) { if (!passed(this, p, now)) return [{ at: 'D' }, seg('duck', 'loop', { to: 'D', loop: true })]; p.dir = p.bow.dir; p.bow = null; return [{ at: 'N' }]; },
  tick(p, now) {
    if (p.bow && !p.bow.on) { if (passed(this, p, now)) p.bow = null; else if (now >= p.bow.at - lead(p)) { p.bow.on = true; if (p.want !== 'waiting') { p.halt = true; this.stay(p); } } }
    if (p.bow?.on && p.node === 'D' && p.seg?.part === 'loop' && passed(this, p, now)) { p.seg = null; p.over = 0; this.stay(p); }
  },
  plan(p, now, busy) {
    const u = p.px, q = this.notch?.gap ?? NOTCH * u, out = [], tired = this.pace.tired, did = (name, secs) => now - (p.did[name] ?? -99) < secs, any = (n) => p.rand() * n | 0;
    // 别人正在做的事先不做，几只才不会一起擦眼睛、一起低头看
    const add = (name, w, play, again) => out.push({ name, w: mates.some(q => q.seen.at(-1) === name) ? w * .3 : w, again, play: () => { p.did[name] = now; return play(); } }), mates = [...this.pets.values()].filter(q => q !== p);
    // 歇一口气：侧着就侧着歇，有时候转回正面
    const rest = (least, most) => ({ run: () => { const at = p.node === 'S' && p.rand() < .7 ? 'S' : 'N', n = p.rand() < .2 ? 0 : least + (p.rand() < .3 ? most - least : 0); p.todo.unshift(...Array.from({ length: n }, () => ({ at, ...(p.rand() < .45 ? seg(at === 'S' ? 'side' : 'idle', 'blink', { to: at, loop: true, hold: .2 + p.rand() * .4 }) : seg(at === 'S' ? 'side' : 'idle', 'breath', { to: at, loop: true, rate: 1.25, hold: p.rand() * .25 })) }))); } });
    // 走 n 格：正好落在刻度上，原来没站正的，路上补回来
    const along = t => { const to = this.grip(t.to); this.claim(p, { to }); return Math.abs(to - p.x) / (t.n * NOTCH * u); };
    // 一串跳：高矮、快慢、停顿都掺着来，偶尔贴着尺子碎步连着蹦，偶尔一下跨两格
    const hops = (t, quick) => { const k = along(t), list = []; let i = 0; while (i < t.n) { const r = p.rand(), big = t.n - i > 1 && r < (quick ? .12 : .22), low = !big && r < (quick ? .8 : .48); list.push(seg('hop', big ? 'big' : low ? 'low' : 'all', { to: 'S', k, rate: .94 + p.rand() * .16, hold: quick || low && p.rand() < .8 ? .02 : p.rand() < .35 ? .02 : .10 + p.rand() * p.rand() * .9 })); i += big ? 2 : 1; } return [...ways.face(p, t.dir), { at: 'S' }, ...list]; };
    // 多半接着往前走，走到头了才掉头；想走远一点，走不了那么远就近一点
    const reach = most => { const go = p.node !== 'N' && p.node !== 'B' && p.rand() < .8 ? p.dir : 0, far = q * (.9 + any(3)); return this.trip(p, { step: q, min: far, max: q * most }, go) ?? this.trip(p, { step: q, min: far, max: q * most }) ?? this.trip(p, { step: q, min: q * .9, max: q * most }); };
    const soar = () => ({ run: () => {
      const set = ['fly', 'turn', 'duck'].map(c => this.clip(c, p.S.who)).every(Boolean), t = set && flight.call(this, p, u); if (!t) return false; const same = p.dir === t.dir, rise = t.over.length ? .5 * u : 0;
      const wait = p.node === 'S' ? (same ? 0 : .7) : p.node === 'P' ? (same ? .29 : 1) : p.node === 'B' ? .75 : .4; this.claim(p, t, true); p.did.fly = now;      // 起飞前先要转身多久
      // 底下的来得及缩脖子再飞：来不及就先眨下眼，等它一等
      const reach_ = o => wait + .35 + Math.max(0, Math.abs(o.x - p.x) - 2.2 * u) / (7.4 * t.k * u), late = Math.max(0, ...t.over.map(o => lead(o) + .12 - reach_(o))), pause = late && Math.max(.36, late); for (const o of t.over) o.bow = { by: p.id, dir: t.dir, at: this.last + reach_(o) + pause, on: false };
      p.todo.unshift(...ways.face(p, t.dir), { at: 'S' }, ...(pause ? [seg('side', 'blink', { to: 'S', loop: true, hold: pause - .36 })] : []), seg('fly', 'up', { to: 'A', k: t.k, rise }), ...Array.from({ length: t.n }, (_, i) => seg('fly', i % 2 || t.n === 1 && p.rand() < .5 ? 'glide' : 'flap', { to: 'A', k: t.k, rise, loop: true })), seg('fly', 'sink', { to: 'A', k: t.k, rise: 'on' }), seg('fly', 'down', { to: 'S', k: t.k, rise: 'on' })); return true; } });
    const row = aloft(this, p) ? null : reach(6), sky = !did('fly', busy ? 7 : 16) && flight.call(this, p, u);
    if (busy) {
      const note = () => ({ at: 'P', ...seg('pace', 'note', { to: 'P', rate: .92 + p.rand() * .2 }) }), reading = mates.some(q => q.seg?.part === 'note');
      if (row) add('read', tired ? 1 : 4.6, () => { const k = along(row), stop = any(row.n + 1); return [...ways.face(p, row.dir), { at: 'P' }, ...Array.from({ length: row.n }, (_, i) => [...(i && i === stop && row.n > 2 && !reading ? [note()] : []), { at: 'P', ...seg('pace', 'step', { to: 'P', k, loop: true, rate: 1 + p.rand() * .3 }) }]).flat(), ...(!reading && p.rand() < .4 ? [note()] : [])]; }, .5);
      if (sky) add('back', tired ? .8 : 3, () => [soar(), { at: 'P' }, note()]);
      if (row) add('dash', tired ? .2 : 1, () => hops(row, true));
      add('note', reading ? .1 : row && !tired ? .4 : 1.2, () => [note()]);
      add('stand', tired ? 2.6 : .7, () => Array.from({ length: p.rand() < .3 ? 2 : 1 }, () => ({ at: 'B', ...seg('busy', 'loop', { to: 'B', loop: true, rate: .95 + p.rand() * .15 }) })));
      return out;
    }
    if (p.node === 'Z') return [{ name: 'nap', w: 1, again: 1, play: () => [{ at: 'N' }] }];
    const quiet = now - Math.max(p.since, p.awake), act = (name, w, secs, play, again) => { if (!did(name, secs)) add(name, w, () => [rest(1, 2), ...play()], again); };
    if (row) act('hop', tired ? .7 : 3.6, 0, () => [{ run: () => { const t = aloft(this, p) ? null : reach(6); if (!t) return false; p.todo.unshift(...hops(t, false)); return true; } }], .4);
    if (sky) act('fly', tired ? .5 : 2.4, 16, () => [soar()]);
    act('focus', 1.7, 15, () => [...(row ? ways.face(p, row.dir) : []), { at: 'S' }, seg('focus', 'all', { to: 'S' })]);
    act('look', 1.3, 14, () => [{ at: 'S' }, seg('side', 'look', { to: 'S' })]);
    act('wipe', 1.2, 30, () => [{ at: 'N' }, seg('wipe', 'all', { to: 'N' })]);
    act('listen', 1, 18, () => [{ at: 'N' }, seg('listen', 'all', { to: 'N' })]);
    act('tilt', .9, 18, () => [{ at: 'N' }, seg('idle', 'fidget', { to: 'N' })]);
    act('tap', 1.2, 36, () => [{ at: 'N' }, seg('tap', 'all', { to: 'N' })]);
    if (quiet > 75) act('nap', Math.min(4, 1 + quiet / 120), 0, () => [{ at: 'Z' }, ...Array.from({ length: 6 + any(8) }, (_, i) => ({ at: 'Z', ...(i && p.rand() < .28 ? seg('nap', 'flick', { to: 'Z' }) : seg('nap', 'loop', { to: 'Z', loop: true, rate: .9 + p.rand() * .2, hold: .1 + p.rand() * .5 })) })), { run: () => { p.awake = this.last; } }, { at: 'N' }]);
    return out;
  },
};
/* 飞的那只从 p 头顶过去了没有（或者不来了） */
function passed(life, p, now) { const { by, dir, at } = p.bow, q = life.pets.get(by); return !q || now > at + 5 || (q.x - p.x) * dir > p.half + q.half - 26 || q.node !== 'A' && q.seg?.clip !== 'fly' && !q.todo.some(t => t.clip === 'fly'); }
/* 有谁正要飞、正在飞。天上一次只有一只；它飞过去之前，底下的先别挪地方 */
const aloft = (life, p) => [...life.pets.values()].some(q => q !== p && (q.node === 'A' || q.seg?.clip === 'fly' || q.todo.some(t => t.clip === 'fly')));
/* 飞去哪：落脚的地方空着，路上的人都缩得了脖子（刚露面的、举着灯的、睡着的、正在动的不行），起落都离他们远一点 */
function flight(p, u) {
  if (aloft(this, p)) return null; const mates = [...this.pets.values()].filter(q => q !== p), low = q => 'NSBP'.includes(q.node) && q.want !== 'waiting' && !q.bow && !q.near && (q.to == null || Math.abs(q.to - q.x) < 2);
  let [lo, hi] = [-Infinity, Infinity]; for (const q of mates) if (!low(q)) { const ends = [q.x, q.to ?? q.x]; if (q.x < p.x) lo = Math.max(lo, ...ends); else hi = Math.min(hi, ...ends); }
  const bays = this.lane(p).map(([a, b]) => [Math.max(a, lo), Math.min(b, hi)]), others = this.others(p), way = { over: true, min: 5.9 * u, max: 40 * u }, t = (p.want === 'busy' && trip(p, others, bays, way, p.rand, -p.dir)) || trip(p, others, bays, way, p.rand); if (!t) return null;      // 忙的时候是往回飞，重新量一遍
  const to = this.grip(t.to), far = Math.abs(to - p.x), over = mates.filter(q => (q.x - p.x) * (q.x - to) < 0);
  if (!free(p, others, bays).some(([a, b]) => to >= a - 1 && to <= b + 1) || over.some(q => Math.abs(to - q.x) < 4.6 * u || Math.abs(p.x - q.x) < 3 * u)) return null;
  const least = UP + SINK + DOWN, n = Math.max(0, Math.round((far / u - least) / MID)); return { to, dir: t.dir, n, k: far / u / (least + n * MID), over };
}
return ({ owl: ways });
})(globalThis);

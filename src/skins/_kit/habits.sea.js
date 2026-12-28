// 由 tools/companions.py 从 companions/habits.sea.js 生成，别直接改。
import { CompanionRoam } from './roam.js';
import { CompanionLife } from './life.js';
/* 启明两只的习性：小海豹、小螃蟹。处境另外还有：
     U 整个在水下 · F 仰面漂着（海豹） · E 离开木头、只露两只眼睛 · HR HL 看着右边、左边的鼠标 · RR RL 往右、往左划到一半（小螃蟹） */
export const sea = (function (G) {
'use strict';
const { GAP } = CompanionRoam;
const { seg } = CompanionLife;
const OFF_LOG = 2.16, CLIMB = -1.96;   // 小螃蟹跳下水落在木头右边多远、从左边多远爬上来（模型单位）
const seal = {
  walks: ['swim', 'dive'],      // 这几件事是挪地方的，在范围外面时只挑它们
  roads: [
    ['B', 'U', seg('dive'), { from: 4, rate: 1.5 }], ['U', 'B', seg('rise', 'all', { toll: 1.3 })], ['U', 'N', seg('enter')], ['N', 'U', seg('leave', 'all', { toll: .3 }), { from: 3, rate: 1.6 }],
    ['U', 'W', seg('wait', 'in', { from: 6 }), { rate: 1.08 }], ['U', 'off', { gone: true }], ['U', 'F', seg('float', 'in')], ['F', 'U', seg('float', 'in', { rev: true, rate: 1.2 }), { rate: 2 }]],
  cuts: { 'busy/loop': [[0, 1, 'B']], 'busy/in': [[0, .3, 'N'], [.7, 1, 'B']], 'idle/': [[0, 1, 'N']], 'dive/': [[0, .28, 'B'], [.84, 1, 'U']], 'rise/': [[0, .18, 'U'], [.62, 1, 'B']], 'leap/': [[0, .08, 'U'], [.88, 1, 'U']], 'enter/': [[0, .2, 'U'], [.85, 1, 'N']], 'leave/': [[0, .35, 'N'], [.85, 1, 'U']], 'catch/': [[0, .04, 'U'], [.66, 1, 'N']], 'float/': [[0, 1, 'F']] },
  /* 别人都在正在看的那只左边，实在没地方才去它右边 */
  lane(p) {
    const bays = this.bays, self = [...this.pets.values()].find(q => q.self); if (p.self || !self) return bays;
    const end = Math.min(self.x, self.to ?? self.x) - self.half - p.half - GAP, left = bays.map(([a, b]) => [a, Math.min(b, end)]).filter(([a, b]) => b >= a); return left.length ? left : bays;
  },
  greet(p, now, busy, fresh) {
    const side = p.near;
    return [{ at: 'N' }, { run: () => { p.met = now; p.dir = side; } }, ...(fresh || p.rand() < .4 ? [seg('idle', 'fidget', { to: 'N', loop: true })] : []), ...this.pause(p, 1, 1)];
  },
  /* 小海豹。gap 是在水下赶路，lead 是冒头时鼻子在身子前面多远 */
  plan(p, now, busy) {
    const u = p.px, out = [], tired = this.pace.tired, add = (name, w, play, again) => out.push({ name, w, again, play: () => [...(busy ? [] : this.pause(p, 1, 3)), ...play()] }), wink = () => ({ at: 'N', ...seg('idle', 'blink', { to: 'N', loop: true, hold: .15 }) }), look = () => ({ at: 'N', ...seg('idle', 'fidget', { loop: true, to: 'N' }) });
    const roomy = this.room(p, 1) > 1.8 * u || this.room(p, -1) > 1.8 * u, swim = this.trip(p, roomy ? { min: 1.7 * u, max: 8.5 * u, step: 2 * u, give: .15 } : { min: 1.3 * u, max: 2 * u, step: 1.6 * u, give: .3 }), far = this.trip(p, { min: 2.6 * u, max: 18 * u, over: true }), hop = !tired && now - this.leapt > 14 ? this.trip(p, { min: 5.2 * u, max: 7.4 * u }) : null;
    const glide = 13;   // 最后一下划完，还会滑出去这么远
    // 划两下就收住鳍滑一段，再接着划：别像节拍器
    const strokes = (n, k) => Array.from({ length: n }, (_, i) => [{ at: 'B', ...seg('busy', 'loop', { loop: true, k, to: 'B', rate: .92 + p.rand() * .26 }) }, ...(i % 2 === 1 && i < n - 1 ? [{ at: 'B', ...seg('busy', 'loop', { loop: true, k: 0, upto: 1, hold: .5 + p.rand() * .35, to: 'B' }) }] : [])]).flat();
    const down = d => p.node === 'B' ? [seg('dive', 'all', { to: 'U', k: Math.min(1, (p.dir === d ? 1 : .7) * this.room(p, p.dir) / (1.35 * u)) })] : p.rand() < .2 ? [{ at: 'U' }] : [{ at: 'N' }, { run: () => { p.dir = d; } }, { at: 'B' }, { run: () => { p.todo.unshift(seg('dive', 'all', { to: 'U', k: Math.min(1, this.room(p, d) / (1.35 * u)) })); } }];
    // 从水下过去：看不见的时候往那边赶，到了再冒出来。up 是怎么冒出来
    const up = (to, d, how) => [{ run: () => { p.dir = d; } }, { gap: .4 + Math.abs(to - p.x) / 260 + p.rand() * .35, lead: how === 'rise' ? 1 : 0, aim: () => (how === 'rise' ? to - d * 1.5 * u : to) }, seg(how, 'all', { to: how === 'rise' ? 'B' : 'N' })];
    if (swim) add('swim', tired ? .3 : 3.4, () => { this.claim(p, swim); if (!roomy) swim.k *= .8; swim.k -= glide / (swim.n * 2 * u); return [...this.face(p, swim.dir), ...strokes(swim.n, swim.k), ...(busy ? [] : this.pause(p, 1, 2))]; }, .5);
    if (far) add('dive', tired ? 1.4 : 3.2, () => { this.claim(p, far, true); const how = p.rand() < (busy ? .72 : .4) ? 'rise' : 'enter'; return [...down(far.dir), ...up(far.to, far.dir, how), ...(how === 'enter' && p.rand() < .5 ? [look()] : [])]; }, .3);
    if (hop) add('leap', 2.4, () => { this.claim(p, hop); this.leapt = now; const k = Math.min(1.12, (hop.far - 1.9 * u) / (3.9 * u)); return [...this.face(p, hop.dir), { at: 'B' }, seg('dive', 'all', { k: .3, rate: 1.25, to: 'U' }), { gap: .16, aim: () => p.x }, seg('leap', 'all', { k, to: 'U' }), { gap: .32, lead: 1, aim: () => hop.to - hop.dir * 1.5 * u }, seg('rise', 'all', { to: 'B' })]; });
    // 挤得没地方去：和旁边那只一前一后潜下去，换个位置冒出来
    const mate = far ? null : [...this.pets.values()].find(q => q !== p && q.S.life === 'seal' && this.free(q) && q.want === p.want && !q.near && q.to == null && q.seg && q.seg.loop && (q.node === 'N' || q.node === 'B'));
    if (mate) add('swap', tired ? 1 : 3, () => { const a = p.x, b = mate.x, d = Math.sign(b - a) || 1; this.claim(p, { to: b }, true); this.stay(mate); this.claim(mate, { to: a }, true); mate.fresh = true; mate.seen.push('swap');
      const go = (q, to, dir, wait) => [{ run: () => { q.dir = dir; } }, { gap: wait, aim: () => to - dir * 1.5 * u }, seg('rise', 'all', { to: 'B' })], sink = q => q.node === 'B' ? [seg('dive', 'all', { to: 'U', k: 0 })] : [{ at: 'U' }];
      mate.todo = [...sink(mate), ...go(mate, a, -d, 1.5)]; return [...sink(p), ...go(p, b, d, 1.9)]; });
    // 歇着也别回正面发呆：侧着身慢慢划，一下只漂十来个像素，画面不用提速
    if (busy) add('drift', tired ? 4 : 1, () => { const a = this.room(p, p.dir), d = a > 24 || a >= this.room(p, -p.dir) ? p.dir : -p.dir, n = 2, k = Math.min(.24, this.room(p, d) / (n * 2 * u)); this.claim(p, { to: p.x + d * n * k * 2 * u }); return [...this.face(p, d), ...strokes(n, k), ...(p.rand() < .5 ? [wink()] : [])]; }, .3);
    add('catch', busy ? .4 : 1, () => { this.claim(p, { to: p.x }); return [...down(p.dir), ...up(p.x, p.rand() < .5 ? 1 : -1, 'catch'), ...(busy ? [wink()] : this.pause(p, 1, 1))]; });
    add('bob', swim || far ? .15 : .9, () => { this.claim(p, { to: p.x }); return [...down(p.dir), ...up(p.x, p.rand() < .5 ? 1 : -1, 'enter'), look()]; });
    add('turn', busy ? .25 : swim || far ? .5 : 2, () => [{ at: 'N' }, ...(busy ? [wink()] : this.pause(p, 1, 1)), { run: () => { p.dir = -p.dir; } }, look()]);
    if (!busy) add('float', 1.6, () => [{ at: 'F' }, ...Array.from({ length: 5 + p.rand() * 6 | 0 }, (_, i) => ({ at: 'F', ...seg('float', i % 4 === 2 ? 'pat' : 'loop', { loop: true, to: 'F' }) })), { at: 'N' }]);
    return out;
  },
};
const crab = {
  roads: [
    ['N', 'Z', seg('nap', 'in')], ['Z', 'N', seg('nap', 'out'), { from: 5, upto: 11, rate: 1.7 }], ['U', 'E', seg('peep', 'in')], ['E', 'U', seg('peep', 'in', { rev: true, rate: 1.3 }), { rate: 2.2 }],
    ['U', 'N', seg('enter', 'all', { from: 7 })], ['U', 'W', seg('pop'), { rate: 1.1 }], ['U', 'off', seg('leave', 'all', { from: 23, end: true })],
    ['RR', 'N', seg('row', 'Rc')], ['RL', 'N', seg('row', 'Lc')], ['E', 'N', seg('climb', 'all', { from: 4, toll: 9 })],
    ...['R', 'L'].flatMap(s => [['N', 'H' + s, seg('hi', 'in' + s)], ['H' + s, 'N', seg('hi', 'in' + s, { rev: true }), { rate: 2 }]])],
  cuts: { 'busy/loop': [[0, 1, 'B']], 'busy/in': [[0, .3, 'N'], [.75, 1, 'B']], 'tug/': [[0, 1, 'B']], 'wipe/': [[0, 1, 'B']], 'idle/': [[0, 1, 'N']], 'row/': [[0, 1, 'N']], 'find/': [[0, 1, 'N']], 'hi/inR': [[0, .4, 'N'], [.6, 1, 'HR']], 'hi/inL': [[0, .4, 'N'], [.6, 1, 'HL']], 'hi/R': [[0, 1, 'HR']], 'hi/keepR': [[0, 1, 'HR']], 'hi/L': [[0, 1, 'HL']], 'hi/keepL': [[0, 1, 'HL']], 'nap/in': [[0, .5, 'N'], [.8, 1, 'Z']], 'nap/loop': [[0, 1, 'Z']], 'nap/out': [[0, .3, 'Z'], [.5, 1, 'N']], 'plop/': [[0, .34, 'N'], [.74, 1, 'U']], 'peep/in': [[0, .4, 'U'], [.6, 1, 'E']], 'peep/': [[0, 1, 'E']], 'climb/': [[0, .42, 'U'], [.62, 1, 'N']], 'enter/': [[.86, 1, 'N']], 'done/': [[.72, 1, 'N']] },
  walks: ['row', 'tug'], at: ['N', 'B', 'Z'], ready: ['pop', 'drop'],
  /* 撒开绳子，一头扎下去捞灯。K：绳子正往水里滑（drop 就是捞灯的第 4 到第 8 格，多一根绳子），接着演第 9 格 */
  next(p) {
    if (p.node === 'K') return seg('wait', 'in', { from: 9, rate: 1.22, to: 'W' });
    if (p.node === 'B' && p.want === 'waiting' && p.hot) { p.waits = 0; return this.meta('drop', p.S.who) ? seg('drop', 'all', { rate: 1.22, to: 'K' }) : seg('wait', 'in', { from: 4, rate: 1.22, to: 'W' }); }
  },
  /* 正在看的这个对话在右边，旁边有别人时少占一点，出了自己那一截也走得回来 */
  lane(p) {
    const n = this.pets.size, [lo, hi] = this.bays[this.bays.length - 1]; if (!p.self) return seal.lane.call(this, p);
    return [[n < 2 ? lo : Math.min(p.x, Math.max(lo, hi - Math.max(70, (hi - lo) * (n < 3 ? .5 : .3)))), hi]];
  },
  greet(p, now, busy, fresh) {
    if (p.node === 'Z') return [{ at: 'Z', ...seg('nap', 'out', { from: 1, upto: 11, rate: 1.4, to: 'N' }) }];      // 先睁一只眼，弹起来，紧接着招手
    const s = p.near > 0 ? 'R' : 'L', at = 'H' + s, keep = { at, ...seg('hi', 'keep' + s, { to: at, loop: true }) }; if (!fresh && busy) return [{ at: 'B', ...seg('busy', 'loop', { to: 'B', loop: true }) }];
    return [{ at }, { run: () => { p.met = now; } }, ...(fresh ? [seg('hi', s, { to: at }), keep] : p.rand() < .3 ? [{ at: 'N', ...seg('idle', 'blink', { to: 'N', loop: true }) }] : [keep, keep])];
  },
  /* 小螃蟹。U、E 的时候木头留在原地（p.x），身子在 p.x + p.out */
  plan(p, now, busy) {
    const u = p.px, out = [], tired = this.pace.tired, two = d => d > 0 ? 'R' : 'L';
    if (busy) {
      const t = this.trip(p, { step: 1.723 * u, min: 1.7 * u, max: 7.2 * u });
      if (t) out.push({ name: 'tug', w: tired ? .8 : 3.2, again: .4, play: () => { this.claim(p, t); return [...Array.from({ length: t.n }, (_, i) => ({ at: 'B', ...seg('tug', two(t.dir), { to: 'B', loop: true, rate: i === t.n - 1 && t.n > 1 ? .84 : 1.16 + p.rand() * .22 }) })), ...(p.rand() < .45 ? [{ at: 'B', ...seg('wipe', 'all', { to: 'B' }) }] : [])]; } });      // 小、小、大，再喘口气
      out.push({ name: 'haul', w: t && !tired ? 1.2 : 2, again: .3, play: () => Array.from({ length: 1 + p.rand() * 2 | 0 }, () => ({ at: 'B', ...seg('busy', 'loop', { to: 'B', loop: true, rate: .9 + p.rand() * .35 }) })) });
      out.push({ name: 'wipe', w: .9, play: () => [{ at: 'B', ...seg('wipe', 'all', { to: 'B' }) }] });
      out.push({ name: 'dash', w: t ? .25 : .7, play: () => [{ at: 'N' }, seg('idle', 'scuttle', { to: 'N', rate: 1.25 }), { at: 'B' }] });
      return out;
    }
    if (p.node === 'Z') return [{ name: 'nap', w: 1, again: 1, play: () => [{ at: 'N' }] }];
    const quiet = now - Math.max(p.since, p.awake), row = this.trip(p, { step: 1.75 * u, give: .15, min: 1.5 * u, max: 8.5 * u })
    const act = (name, w, play, again) => out.push({ name, w, again, play: () => [{ run: () => { p.did[name] = now; } }, ...this.pause(p, p.rand() < .3 ? 0 : 1, 1), ...play()] });
    if (row) act('row', tired ? .6 : 3.6, () => [{ run: () => { const t = this.trip(p, { step: 1.75 * u, give: .15, min: 1.5 * u, max: 8.5 * u }); if (!t) return false; this.claim(p, t); const d = two(t.dir), mid = 'R' + d, o = { k: t.k, loop: true }; p.todo.unshift(...(t.n === 1 ? [{ at: 'N', ...seg('row', d, { ...o, to: 'N' }) }] : [{ at: 'N', ...seg('row', d + 'a', { ...o, to: mid }) }, ...Array.from({ length: t.n - 1 }, () => ({ at: mid, ...seg('row', d + 'b', { ...o, to: mid }) })), { at: mid, ...seg('row', d + 'c', { ...o, to: 'N' }) }])); return true; } }], .3);
    if (!tired && now - (p.dipped ?? -99) > 38) act('dip', 2.2, () => [{ at: 'N' }, { run: () => { const t = dip.call(this, p, u); if (!t) return false; p.dipped = now; p.todo.unshift(...t); return true; } }]);
    if (now - (p.found ?? -99) > 26) act('find', 1.6, () => [{ run: () => { p.found = now; } }, seg('find', 'all', { to: 'N' })]);
    for (const f of ['fidget', 'bubble', 'scuttle']) if (now - (p.did[f] ?? -99) > 20) act(f, 1, () => [seg('idle', f, { to: 'N', loop: true })]);
    // 往两边瞅一眼：眼柄先转，身子跟着歪过去
    for (const d of ['R', 'L']) if (now - (p.did['glance' + d] ?? -99) > 14) act('glance' + d, .8, () => [{ at: 'H' + d, ...seg('hi', 'keep' + d, { to: 'H' + d, loop: true }) }, { at: 'N' }]);
    if (quiet > 75) act('nap', Math.min(4, 1 + quiet / 120), () => [{ at: 'Z' }, ...Array.from({ length: 7 + p.rand() * 9 | 0 }, () => ({ at: 'Z', ...seg('nap', 'loop', { to: 'Z', loop: true, hold: .25 }) })), { run: () => { p.awake = now; } }, { at: 'N' }]);
    return out;
  },
};
/* 扑通跳下去，露着两只眼睛溜一圈，再爬回木头 */
function dip(p, u) {
    const [lo, hi] = this.bays[this.bays.length - 1], near = side => this.others(p).flatMap(o => [o.x, o.to ?? o.x].map(x => ({ d: side * (x - p.x), h: o.half }))).filter(o => o.d > 0).map(o => o.d - o.h - 34);
    const right = Math.min(hi + 64 - p.x, ...near(1)), left = Math.min(p.x - lo + 40, ...near(-1)), step = 1.05 * u, look = { at: 'E', ...seg('peep', 'look', { to: 'E' }) }; if (right < OFF_LOG * u) return null;
    const dash = (to, secs) => ({ gap: secs, key: 'out', aim: () => to }), dir = d => ({ run: () => { p.dir = d; } }), dock = CLIMB * u, todo = [seg('plop', 'all', { to: 'U', sets: OFF_LOG * u })]; if (left > 3.1 * u) p.to = p.x + dock;
    if (left <= 3.1 * u) return [...todo, dash(0, .4), seg('enter', 'all', { from: 7, to: 'N', sets: 0 })];      // 左边挨着别人：从木头后面翻上来
    if (right > 3.6 * u && p.rand() < .6) return [...todo, dash(Math.min(right, (3.4 + p.rand() * 1.2) * u), .24), dir(1), look, { at: 'U' }, dash(dock, .6), seg('climb', 'all', { to: 'N', sets: 0 })];      // 右边宽：离木头远点冒头看一圈，再从木头底下钻到左边爬上来
    const n = left > 4.2 * u ? 1 + Math.round(p.rand()) : 0; p.to = p.x + dock - n * step;      // 直接钻到左边冒头，溜回木头边，爬上来
    return [...todo, dash(dock - n * step, .55), dir(1), look, ...Array.from({ length: n }, () => ({ at: 'E', ...seg('peep', 'loop', { to: 'E', loop: true, rate: 1.4 }) })), { at: 'E', ...seg('climb', 'all', { from: 4, to: 'N', sets: 0 }) }];
  }
return ({ seal, crab });
})(globalThis);

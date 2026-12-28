// 由 tools/companions.py 从 companions/habits.rabbit.js 生成，别直接改。
import { CompanionRoam } from './roam.js';
import { CompanionLife } from './life.js';
/* 远山的墨兔的习性。它住在山脊上，脚下有高有低：上坡小步，下坡大步。处境另外还有：
     R 四脚着地 · C 嘴里叼着草的 R · U 化成了一滴墨 · H 看着鼠标 · Tn Tr Tc 掉头掉到一半（坐着的、趴着的、叼着草的）
   它没有光向，整只能照镜子，朝哪边都是同一份画。 */
export const rabbit = (function (G) {
'use strict';
const { trip } = CompanionRoam;
const { seg } = CompanionLife;
const STEP = { low: .95, all: 1.7, big: 2.9 }, LONG = { low: 6, all: 7, carry: 7, big: 9 };   // 三种步子画出来各有多远（模型单位）、各有几格
const NOSE = 1.58, TIP = 1.82, SPLAT = .17;      // 收成一滴墨时，那滴在身子前面多远、多高；落地拍扁要多久
const rabbit = {
  roads: [
    ['N', 'R', seg('down')], ['R', 'N', seg('down', 'all', { rev: true, rate: 1.1 }), { rate: 2.2 }], ['C', 'N', seg('down', 'spit'), { rate: 1.9 }], ['C', 'B', seg('stow')],
    ['N', 'U', seg('melt', 'all', { toll: 2 })], ['U', 'N', seg('enter', 'all', { from: 1, rate: 1.25 })], ['U', 'W', seg('lit')],
    ['N', 'Z', seg('nap', 'in')], ['Z', 'N', seg('nap', 'out'), { from: 3, upto: 12, rate: 1.7 }], ['N', 'H', seg('hi', 'in')], ['H', 'N', seg('hi', 'in', { rev: true }), { rate: 2 }]],
  cuts: {
    'busy/loop': [[0, 1, 'B']], 'busy/in': [[0, .3, 'N'], [.75, 1, 'B']], 'idle/': [[0, 1, 'N']], 'down/all': [[0, .3, 'N'], [.7, 1, 'R']], 'down/spit': [[.7, 1, 'N']], 'sniff/': [[0, 1, 'R']],
    'hop/carry': [[0, .14, 'C'], [.72, 1, 'C']], 'hop/': [[0, .14, 'R'], [.72, 1, 'R']], 'turn/a': [[0, .33, 'N']], 'turn/b': [[.5, 1, 'N']], 'turn/Ra': [[0, .33, 'R']], 'turn/Rb': [[.5, 1, 'R']], 'turn/Ca': [[0, .33, 'C']], 'turn/Cb': [[.5, 1, 'C']],
    'melt/': [[0, .2, 'N'], [.97, 1, 'U']], 'lit/': [[.95, 1, 'W']], 'enter/': [[.86, 1, 'N']], 'leave/': [[0, .22, 'N']], 'done/': [[.72, 1, 'N']],
    'groom/': [[0, .08, 'N'], [.8, 1, 'N']], 'wash/': [[0, 1, 'N']], 'leaf/all': [[0, .34, 'N'], [.48, 1, 'N']], 'leaf/pass': [[0, 1, 'N']], 'perk/': [[0, 1, 'N']], 'nap/in': [[0, .5, 'N'], [.85, 1, 'Z']], 'nap/loop': [[0, 1, 'Z']], 'nap/flick': [[0, 1, 'Z']], 'nap/out': [[0, .15, 'Z'], [.62, 1, 'N']],
    'pick/': [[0, .55, 'R'], [.8, 1, 'C']], 'stow/': [[0, .25, 'C'], [.85, 1, 'B']], 'hi/in': [[0, .4, 'N'], [.6, 1, 'H']], 'hi/': [[0, 1, 'H']] },
  walks: ['hop', 'home', 'melt'], at: ['N', 'B', 'Z', 'R', 'H'], ready: ['down', 'lit'], mirror: true, crisp: true, skips: { 'groom/all': 15 }, lies: /^(hop|sniff|pick|down)$/, turns: true, grips: true, slopes: true, brisk: 14.5,
  rests: { R: seg('sniff'), C: seg('hop', 'carry', { from: 6, hold: .1 }), H: seg('hi', 'keep') },
  easy: s => !(s.clip === 'nap' && s.part === 'out'),
  lane(p) { const [lo, hi] = this.bays[this.bays.length - 1], n = this.pets.size; if (n < 2) return this.bays; return p.self ? [[Math.min(p.x, lo + .42 * (hi - lo)), hi]] : [[lo, Math.max(lo, p.x, hi - 3.6 * p.px)]]; },
  /* 掉头蹦到半空，左右就在这一格换过去，再落下来 */
  next(p) {
    const t = { Tn: ['b', 'N'], Tr: ['Rb', 'R'], Tc: ['Cb', 'C'] }[p.node]; if (t) { p.dir = -p.dir; return seg('turn', t[0], { to: t[1] }); }
    if (p.want !== 'busy') p.keeps = null;
  },
  /* 一滴墨飞过去：先往上抛一点，划一道弧落到那边的山脊上 */
  air(p, s, e) {
    const u = p.px, g = this.ground ?? (() => p.y), far = s.x1 - s.x0, d = Math.sign(far) || p.dir, up = s.h0 ?? TIP * u, arc = s.h0 == null ? Math.min(2 * u, .7 * u + Math.abs(far) * .09) : 0, nose = s.h0 == null ? NOSE * u * p.dir : 0, land = s.h0 == null ? 1 - SPLAT / s.gap : 1;
    if (e >= land) { p.lift = 0; return { p, x: s.x1, y: g(s.x1), dir: d, a: 1, drop: { flat: Math.min(1, (e - land) / (1 - land)) } }; }      // 到了：啪地拍扁在山脊上
    e /= land; const at = q => { const k = Math.max(0, q) ** 1.35, h = up * (1 - k) * (s.h0 == null ? 1 : 1 + k) + 4 * arc * k * (1 - k); return [s.x0 + nose * (1 - k) + far * k, g(s.x0) + (g(s.x1) - g(s.x0)) * k - h, h]; }, [x, y, h] = at(e), [x2, y2] = at(e + .01), tail = {}; for (const k of [.09, .19, .30]) if (e > k) { const [a, b] = at(e - k); tail[k] = [a, b]; }
    p.lift = Math.max(0, h); const w = 100 / s.gap; return { p, x, y, dir: d, a: 1, drop: { vx: (x2 - x) * w, vy: (y2 - y) * w, tail } };
  },
  /* 掉头：坐着、趴着、叼着草，各有各的蹦法 */
  face(p, dir) { return { run: () => { if (p.dir === dir) return; const [a, to, at] = p.node === 'R' ? ['Ra', 'Tr', 'R'] : p.node === 'C' ? ['Ca', 'Tc', 'C'] : ['a', 'Tn', 'N']; p.todo.unshift({ at, ...seg('turn', a, { to }) }); } }; },
  greet(p, now, busy, fresh) {
    if (p.node === 'Z') return [{ at: 'N' }]; const keep = { at: 'H', ...seg('hi', 'keep', { to: 'H', loop: true }) };
    return [{ at: 'N' }, rabbit.face(p, p.near), { at: 'H' }, { run: () => { p.met = now; } }, ...(fresh ? [seg('hi', 'hi', { to: 'H' })] : []), keep, keep];
  },
  plan(p, now, busy) {
    const u = p.px, out = [], tired = this.pace.tired, did = (name, secs) => now - (p.did[name] ?? -99) < secs, any = n => p.rand() * n | 0, mates = [...this.pets.values()].filter(q => q !== p);
    const add = (name, w, play, again) => out.push({ name, w: mates.some(q => q.seen.at(-1) === name) ? w * .3 : w, again, play: () => { p.did[name] = now; return play(); } });
    const rest = (least, most) => ({ run: () => { const at = p.node === 'R' && p.rand() < .6 ? 'R' : 'N', n = p.rand() < .2 ? 0 : least + (p.rand() < .3 ? most - least : 0); p.todo.unshift(...Array.from({ length: n }, () => ({ at, ...(at === 'R' ? seg('sniff', 'all', { to: 'R', loop: true, rate: .85 + p.rand() * .4 }) : p.rand() < .45 ? seg('idle', 'blink', { to: 'N', loop: true, hold: .2 + p.rand() * .4 }) : seg('idle', 'breath', { to: 'N', loop: true, rate: 1.25, hold: p.rand() * .25 })) }))); } });
    const reach = (least, most) => { const go = p.rand() < .7 && p.node !== 'B' ? p.dir : 0, way = { min: least * u, max: most * u }; return this.trip(p, way, go) ?? this.trip(p, way) ?? this.trip(p, { min: 1.3 * u, max: most * u }); };
    const run = (to, part) => ({ run: () => { p.todo.unshift(...route.call(this, p, to, part)); } });
    // 化成一滴墨，从别的山头洇出来：能从别人头顶过
    const hide = () => { const t = this.trip(p, { over: true, min: 4 * u, max: 30 * u }); return t && Math.abs(t.to - p.x) > 4 * u ? t : null; };
    const melt = () => ({ run: () => { const t = hide(); if (!t) return false; p.keeps = null; this.claim(p, t, true); p.did.melt = now; p.todo.unshift({ at: 'N' }, rabbit.face(p, t.dir), { at: 'N' }, seg('melt', 'all', { to: 'U' }), { gap: .42 + SPLAT + t.far / 520, aim: () => t.to }, seg('enter', 'all', { from: 1, rate: 1.25, to: 'N' })); return true; } });
    const row = reach(busy ? 3.2 : 1.5, busy ? 9 : 8), sky = !did('melt', busy ? 13 : 20) && hide();
    if (busy) {
      if (this.strays(p)) add('home', 5, () => [{ run: () => { const t = reach(1.5, 8); if (!t) return false; this.claim(p, t); p.todo.unshift({ at: 'R' }, rabbit.face(p, t.dir), { at: 'R' }, run(t.to)); return true; } }], 1);
      const pound = n => Array.from({ length: n }, () => ({ at: 'B', ...seg('busy', 'loop', { to: 'B', loop: true, rate: .92 + p.rand() * .22 }) }));
      if (p.node !== 'B') return [...out, { name: 'pound', w: 1, again: 1, play: () => [...(p.node === 'N' && !did('start', 9) ? [{ run: () => { p.did.start = now; } }, { at: 'N', ...seg('idle', 'breath', { to: 'N', loop: true, upto: 1 + any(4), hold: p.rand() * .7 }) }] : []), ...pound(1 + any(2))] }];
      // 刚来活时各等各的，几只才不会一起砸下去
      if (row) add('errand', tired ? 1 : 4.4, () => { const home = p.x; this.claim(p, row); p.keeps = home; return [{ at: 'R' }, rabbit.face(p, row.dir), { at: 'R' }, run(row.to), { at: 'R' }, seg('pick', 'all', { to: 'C' }), { run: () => { this.claim(p, { to: home }); } }, rabbit.face(p, -row.dir), run(home, 'carry'), { run: () => { p.keeps = null; p.todo.unshift(...(p.rand() < .5 ? [rabbit.face(p, row.dir)] : [])); } }, { ...seg('stow', 'all', { to: 'B' }) }, ...pound(1 + any(3))]; }, .5);
      if (sky) add('melt', tired ? .4 : 1.7, () => [melt(), ...pound(1 + any(2))]);
      add('pound', tired ? 3 : row ? 1 : 2.4, () => pound(1 + any(2)), .3);
      add('listen', .5, () => [{ at: 'N' }, seg('idle', 'fidget', { to: 'N' })]);
      return out;
    }
    if (p.node === 'Z') return [{ name: 'nap', w: 1, again: 1, play: () => [{ at: 'N' }] }];
    const quiet = now - Math.max(p.since, p.awake), act = (name, w, secs, play, again) => { if (!did(name, secs)) add(name, w, () => [rest(1, 2), ...play()], again); };
    if (row) act('hop', tired ? .7 : 3.8, 0, () => [{ run: () => { const t = reach(1.5, 8); if (!t) return false; this.claim(p, t); p.todo.unshift({ at: 'R' }, rabbit.face(p, t.dir), { at: 'R' }, run(t.to)); return true; } }], .4);
    if (sky) act('melt', tired ? .5 : 2, 20, () => [melt()]);
    act('leaf', 1.9, 90, () => [{ at: 'N' }, seg('leaf', 'all', { to: 'N' })]);
    if (!did('leaf', 45)) act('pass', 1.2, 60, () => [{ at: 'N' }, seg('leaf', 'pass', { to: 'N' })]);
    act('groom', 1.5, 28, () => [{ at: 'N' }, seg('groom', 'all', { to: 'N' })]);
    act('wash', 1.3, 26, () => [{ at: 'N' }, seg('wash', 'all', { to: 'N' })]);
    act('perk', 1.3, 17, () => [{ at: 'N' }, seg('perk', 'all', { to: 'N' })]);
    act('listen', .9, 18, () => [{ at: 'N' }, seg('idle', 'fidget', { to: 'N' })]);
    act('about', .6, 22, () => [{ at: 'N' }, rabbit.face(p, -p.dir), { at: 'N' }]);
    if (quiet > 75) act('nap', Math.min(4, 1 + quiet / 120), 0, () => [{ at: 'Z' }, ...Array.from({ length: 6 + any(8) }, (_, i) => ({ at: 'Z', ...(i && p.rand() < .28 ? seg('nap', 'flick', { to: 'Z' }) : seg('nap', 'loop', { to: 'Z', loop: true, rate: .9 + p.rand() * .2, hold: .1 + p.rand() * .4 })) })), { run: () => { p.awake = this.last; } }, { at: 'N' }]);
    return out;
  },
};
/* 从这儿蹦到 to，每一步看脚下的坡：上坡小步、慢一点，下坡大步、快一点；最后一步正好落在那儿。隔几步歇一下，趴着闻一闻 */
function route(p, to, part) {
  const u = p.px, g = this.ground, d = Math.sign(to - p.x), list = [], at = part === 'carry' ? 'C' : 'R', sniff = p.want === 'busy' ? .08 : .22; let x = p.x, fresh = true;
  for (let i = 0; i < 40 && (to - x) * d > 3; i++) {
    const left = (to - x) * d, rise = g ? (g(x) - g(x + d * 24)) / 24 : 0, like = Math.min(3.1, Math.max(.75, rise > 0 ? 1.7 - rise * 2.6 : 1.7 - rise * 3.4)) * (.9 + p.rand() * .2) * u, most = (part ? 2.4 : 3.4) * u, len = Math.min(most, left < Math.min(most, like * 1.3) ? left : left < like * 2 ? left / 2 : like), l = len / u;
    const kind = part ?? (l < 1.3 ? 'low' : l < 2.25 ? 'all' : 'big'), k = l / (STEP[kind] ?? STEP.all); x += d * len;
    // 一秒十二格不加减快慢，靠加减格子：连着跑时蹲的那格、站定的那格都省了，起步、收步、爬陡坡、隔几步才留着
    const more = (to - x) * d > 3, stop = more && !part && p.rand() < sniff, last = !more || stop, squat = fresh || rise > .2 || p.rand() < .2; fresh = stop;
    list.push(seg('hop', kind, { to: at, k: Math.min(1.5, Math.max(.3, k)), from: squat ? 0 : kind === 'big' ? 2 : 1, upto: LONG[kind] - (last ? 0 : 1) }));
    if (stop) list.push(seg('sniff', 'all', { to: 'R', loop: true, rate: 1 + p.rand() * .5 }));
  }
  return list;
}
return ({ rabbit });
})(globalThis);

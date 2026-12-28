// 由 tools/companions.py 从 companions/life.js 生成，别直接改。
import { CompanionRoam } from './roam.js';
/* 每只伙伴的日子怎么过：手上演哪一段、下一段接什么、走到哪了。不碰画面，素材好没好、怎么画都在 companions.js。
   几个站得住的“处境”（node），动作都是从一处到另一处：
     off 不在场 · N 平常的样子 · B 忙的架势 · W 举着灯 · Z 睡着 · 别的各有各的，写在每种动物自己的“习性”里
   走动的位移写在素材里（go：每一拍走多远），这里照着拍子加，所以划一下水走一段，脚不滑。
   习性一种动物一份（habits.*.js，哪套皮肤用谁就只带谁的）：
     roads 从哪到哪演什么 · cuts 演到哪一截时等于已经站在哪儿，可以马上改主意（按这一段的比例）
     plan 平时、忙的时候有哪些事可做 · greet 鼠标来了怎么招呼 · lane 在哪一带活动 · next 抢在前面的特别接法 · at 停在这几处时能接着想下一件 */
export const CompanionLife = (function (G) {
'use strict';
const { dice, free, spot, trip, deal, Pace, GAP } = CompanionRoam;
const FADE = .11;    // 半路打断时，两张之间叠着换过去的时间
const EDGE = 14;     // 水上的收了劲还会滑，滑出边上这么多不算出界
const NEAR = 74, FAR = 104;   // 鼠标离多近算靠近，离多远才算走开
function hash(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); h ^= h >>> 13; h = Math.imul(h, 1540483477); return (h ^ h >>> 15) >>> 0; }
const seg = (clip, part = 'all', o = {}) => ({ clip, part, ...o });

/* 从哪到哪、演什么。quick 是急着去举灯时换用的演法：跳过蓄力，放快 */
const ROADS = [
    ['off', 'N', seg('enter')], ['N', 'B', seg('busy', 'in')], ['B', 'N', seg('busy', 'in', { rev: true, rate: 1.5 }), { rate: 1.9 }],
    ['N', 'W', seg('wait', 'in'), { from: 2, rate: 1.22 }], ['W', 'N', seg('wait', 'out')], ['N', 'off', seg('leave', 'all', { end: true })] ];

class Life {
  /* clip(名, 谁) → 解好的一段或 null（没解好就开始解）；meta(名, 谁) → 素材说明；bad(名, 谁) 这段坏了 */
  constructor({ clip, meta, bad = () => false, seed = null, habits = G.CompanionHabits ?? {} }) { Object.assign(this, { clip, meta, bad, habits, notch: null, land: null, ground: null, sun: 1, shifted: null, pets: new Map(), left: new Map(), motion: 'lively', roam: false, bays: null, pace: new Pace(), seed: seed ?? (Math.random() * 2 ** 31 | 0), last: 0, turn: 0, leapt: -99, mouse: null }); }
  get still() { return this.motion === 'still'; }
  habit(p) { return this.habits[p.S.life]; }

  // ── 名单变了 ──
  add(it, S, look, now, after) {
    const p = { id: it.id, S, after, look, sd: hash(String(it.id)), node: it.here && !after ? 'N' : 'off', seg: null, x: it.x, y: it.y, out: 0, dir: this.habits[S.life]?.mirror ? this.sun : 1, tilt: 0, v: 0, lamp: 0, since: now, awake: now, todo: [], seen: [], did: {}, home: true, half: S.half ?? 52, px: S.px * (it.scale || 1) };
    p.rand = dice(hash(it.id + '~' + this.seed)); this.pets.set(it.id, p); if (it.frame) p.pin = it.frame; return p;
  }
  /* 能走动的几段水面。land 是窗口摆成什么样（不给就当每次都变了）：
     没变，只是范围宽了窄了（旁边来了一只、走光了）：谁都不挪，手上这一下照样演完；去的地方出了界就不去了，已经在外面的自己走回来（见 think、trip）
     变了：大家按原来的比例挪过去。返回要不要重新排开 */
  shore(bays, on, notch = null, land = null) {
    const old = this.bays, same = land !== null && land === this.land; this.notch = notch; this.land = land; this.roam = on && Boolean(bays?.length); if (!bays?.length) return false; this.bays = bays;
    if (!old) return true; if (String(old) === String(bays)) return false;
    if (same) { for (const p of this.pets.values()) if (this.strays(p, p.to) || this.strays(p, p.keeps)) { this.stay(p); p.keeps = null; } return false; }
    // 从右往左数第几段还是第几段；那一段没了就挪到最右边那段
    const f = x => { let i = 0; old.forEach(([a, b], k) => { const d = Math.max(a - x, x - b, 0), e = Math.max(old[i][0] - x, x - old[i][1], 0); if (d < e) i = k; }); const [a, b] = old[i], [c, d] = bays[Math.max(0, bays.length - old.length + i)] ?? bays[bays.length - 1]; return c + Math.min(1, Math.max(0, b > a ? (x - a) / (b - a) : 1)) * (d - c); };
    this.shifted = this.last;      // 手上的位移先停住，剩下的动作原地演完：不然刚排开又滑到别人身上
    for (const p of this.pets.values()) { if (p.want === 'leave') { this.exit(p); continue; } p.lost = true; if (p.home) continue; this.stay(p); p.to = null; p.v = 0; this.shift(p, this.grip(f(p.x))); }
    return true;
  }
  /* x 在这几段外面多远；在里面是 0 */
  strays(p, x = p.x) { return x != null && this.outside(x) > (this.habit(p)?.grips ? 4 : EDGE); }      // 出界了，得专门走回来
  outside(x, bays = this.bays) { return Math.max(0, Math.min(...bays.map(([a, b]) => Math.max(a - x, x - b)))); }
  /* 整只都能照镜子的（墨兔，没有光向），不带 alt 的段落也跟着 p.dir 翻 */
  flips(p, c) { return c.m.alt || this.habit(p)?.mirror; }
  /* 脚下多高、多斜。跳在半空时沿着起跳和落脚那两点的连线走，底下的小起伏不跟 */
  foot(p) {
    const g = this.ground; if (!g) return; const s = p.seg, lie = this.habit(p)?.lies, flat = lie && s?.clip && lie.test(s.clip), d = p.dir, lean = x => flat ? Math.atan((g(x + d * 18) - g(x - d * 2)) / (d * 20)) : Math.atan2(g(x + 9) - g(x - 9), 18); let y = g(p.x), a = lean(p.x);
    if (s?.go && s.c?.m.hop && Math.abs(s.x1 - s.x0) > 1) { const u = Math.min(1, Math.max(0, (p.x - s.x0) / (s.x1 - s.x0))); y = Math.min(y, g(s.x0) + (g(s.x1) - g(s.x0)) * u); a = lean(s.x0) + (lean(s.x1) - lean(s.x0)) * u; }
    p.y = y; const want = flat ? 1 : .3; p.lie = (p.lie ?? want) + (want - (p.lie ?? want)) * .35; p.tilt = a * p.lie;      // 趴着跑时身子贴着坡，立着时只斜一点点
  }
  /* 有刻度的地方（尺子）只站在格子上；没有就原样 */
  grip(x) { const g = this.notch; return g ? g.at + Math.round((x - g.at) / g.gap) * g.gap : x; }
  rich(p) { const w = this.habit(p); if (!w) return false; if (!p.full) p.full = Object.keys(w.cuts).every(k => this.meta(k.split('/')[0], p.S.who)); return p.full; }
  /* 能不能到处走：活泼档、素材到齐了 */
  free(p) { return this.roam && this.motion === 'lively' && !p.pin && this.rich(p); }
  /* 别人占着哪些地方。在水面上走的占一整路；从水下过去的只占两头，已经下水、在半空的只占要露面、落脚的那头 */
  others(p) { return [...this.pets.values()].filter(q => q !== p).flatMap(q => { const { x, to, half } = q; const mill = q.keeps == null ? [] : [{ x, half, to: q.keeps }]; if (to == null || !q.dives) return [{ x, half, to }, ...mill]; return [...(this.under(q) ? [] : [{ x, half }]), { x: to, half }, ...mill]; }); }      // keeps：走开一会儿还要回来的地方，连同回去的路都留着
  under(q) { return q.node === 'U' || q.node === 'A' || Boolean(q.seg && q.seg.gap); }
  /* 要在 x 冒出来：那儿有没有别人露着，或者有人先说好了要从那儿冒出来 */
  clash(p, x) { for (const q of this.pets.values()) if (q !== p && q.node !== 'off' && Math.abs((this.under(q) ? q.to ?? q.x : q.x) - x) < p.half + q.half - 8 && (!this.under(q) || (q.asked ?? 0) < (p.asked ?? 0))) return true; return false; }
  /* 整只挪到 x。正在走、正在水下赶路的，也就地算到了 */
  shift(p, x) { const by = x - p.x; p.x = x; const s = p.seg; if (!s || s.key !== 'x') return; s.x0 += by; if (s.gap) s.x0 = s.x1 = x; else if (s.go) { s.go = null; s.x0 = s.x1 = x; } }
  /* 窗口宽窄变了以后重新排开：先后不变，挪得最少，谁也不挨谁；潜着的、飞着的也算，它们待会儿就从那儿露面。实在排不下就各回各的老位置。homes：编号 → x */
  spread(homes) {
    const all = [...this.pets.values()].filter(p => homes.has(p.id)).sort((p, q) => p.x - q.x || homes.get(p.id) - homes.get(q.id)), n = all.length, near = (p, q) => p.half + q.half;
    if (!all.some((p, i) => i && p.x - all[i - 1].x < near(p, all[i - 1]) - 10)) return;
    const g = this.habit(all[0])?.grips && this.notch, up = x => g ? g.at + Math.ceil((x - g.at) / g.gap - 1e-6) * g.gap : x, down = x => g ? g.at + Math.floor((x - g.at) / g.gap + 1e-6) * g.gap : x; let best = null;
    // 哪几只在哪一段：先后不变，一共没几种，挨个试
    const seat = (i, k, xs) => {
      if (i === n) { const cost = xs.reduce((sum, x, j) => sum + Math.abs(x - all[j].x), 0); if (!best || cost < best.cost) best = { cost, xs }; return; }
      if (k >= this.bays.length) return;
      for (let m = 0; i + m <= n; m++) {      // 这一段里坐 m 只：从左往右推开，再从右往左推回来
        const [lo, hi] = this.bays[k], row = all.slice(i, i + m), at = []; row.forEach((p, j) => { at[j] = up(Math.max(lo, p.x, j ? at[j - 1] + near(p, row[j - 1]) : lo)); if (g) at[j] = Math.max(up(lo), j ? up(at[j - 1] + near(p, row[j - 1])) : -Infinity, down(p.x)); });
        for (let j = m - 1; j >= 0; j--) at[j] = Math.min(at[j], down(j === m - 1 ? hi : at[j + 1] - near(row[j], row[j + 1]))); if (m && at[0] < lo - .5) break; seat(i + m, k + 1, [...xs, ...at]);
      }
    };
    seat(0, 0, []); all.forEach((p, i) => { this.stay(p); p.to = null; p.v = 0; p.home = !best; this.shift(p, best ? best.xs[i] : homes.get(p.id)); });
  }
  settle(p, home) { p.x = home; if (this.free(p)) { const o = this.others(p), x = spot(home, p, o, this.lane(p)) ?? spot(home, p, o, this.bays); if (x !== null) p.x = x; } if (this.habit(p)?.grips) p.x = this.grip(p.x); }

  // ── 下一段放什么 ──
  has(p, clip, part) { const m = this.meta(clip, p.S.who); return Boolean(m && (part === 'all' || (m.seg && m.seg[part]))); }
  /* 段名里的 * 换成现在朝哪边：R 右、L 左 */
  roads(p) { if (!this.rich(p)) return ROADS; const s = p.dir < 0 ? 'L' : 'R'; return [...ROADS, ...this.habit(p).roads].map(r => r[2].part === '*' ? [r[0], r[1], { ...r[2], part: s }, r[3]] : r); }
  cost(p, s) { if (s.gone) return .1; const m = this.meta(s.clip, p.S.who); if (!m) return 99; const n = ((m.seg && m.seg[s.part]) || m.sizes).length - (s.from || 0); return n / (((m.fps && (m.fps[s.part] || m.fps.all)) || 12) * (s.rate || 1)) + (s.toll || 0); }   // toll：会往前游一段，不是真要去游就别走这条
  /* 从现在的处境到 to，第一步演什么 */
  road(p, to, quick) {
    if (p.node === to) return null; const list = this.roads(p), best = new Map([[p.node, 0]]), first = new Map(), open = new Set([p.node]);
    while (open.size) {
      let n = null; for (const k of open) if (n === null || best.get(k) < best.get(n)) n = k; open.delete(n); if (n === to) break;
      for (const [a, b, s, q] of list) { if (a !== n || b !== to && (b === 'W' || b === 'off')) continue;      // 灯只表示“等你”，不能为了抄近路举一下
        const one = quick && q ? { ...s, ...q } : s, c = best.get(n) + this.cost(p, one); if (c < (best.get(b) ?? Infinity)) { best.set(b, c); first.set(b, n === p.node ? { ...one, to: b } : first.get(n)); open.add(b); } }
    }
    return first.get(to) ?? null;
  }
  next(p, now) {
    const w = p.want, n = p.node;
    if (n === 'J') { const [clip, part, to, from] = p.jump; p.waits = 0; return seg(clip, part, { to, from }); }          // 小螃蟹的忙和等你都是钳子扎进水里：从那一刻直接接过去，不用先坐回来
    if (n === 'off') return w === 'leave' ? null : this.road(p, 'N');
    const join = (a, b) => { const m = this.meta(a, p.S.who); return m && m.join && m.join[b]; }; let j;
    const own = this.rich(p) && this.habit(p).next?.call(this, p, now); if (own) return own;
    if (n === 'B' && w === 'waiting' && (j = join('busy', 'wait'))) return seg('busy', 'in', { rev: true, rate: p.hot ? 1.7 : 1.3, from: j[0], to: 'J', jump: ['wait', 'in', 'W', j[1]] });
    if (n === 'W' && w === 'busy' && (j = join('wait', 'busy'))) return seg('wait', 'out', { upto: j[0] + 1, to: 'J', jump: ['busy', 'in', 'B', j[1]] });
    if (w === 'waiting') { if (n === 'W') { p.hot = false; return this.waitRest(p); } p.waits = 0; this.stay(p); return this.road(p, 'W', p.hot); }
    if (n === 'W') return this.has(p, 'wait', 'out') ? this.road(p, 'N') : seg('wait', 'in', { rev: true, to: 'N', rate: 1.5 });
    if (w === 'done' && !p.partied) { this.stay(p); if (n !== 'N') return this.road(p, 'N'); p.partied = true; return seg('done', 'all', { to: 'N' }); }
    if (w === 'leave' || (w === 'done' && (p.gone || !p.stay))) { this.stay(p); return this.road(p, 'off'); }
    const busy = w === 'busy';
    if (!this.free(p)) { this.stay(p); if (busy) return n === 'B' ? seg('busy', 'loop', { to: 'B', loop: true }) : this.road(p, 'B'); return n === 'N' ? this.rest(p) : this.road(p, 'N'); }
    return this.live(p, now, busy);
  }
  /* 不走了：正划着的这一下划到哪就算到哪 */
  stay(p) { p.todo = []; p.held = null; p.to = p.seg && p.seg.key === 'x' && p.seg.x1 !== undefined ? p.seg.x1 : null; }
  waitRest(p) { const n = (p.waits = (p.waits || 0) + 1) % 4, part = n === 1 ? 'wave' : n === 3 ? 'blink' : 'loop';   // 灯一站稳就招呼一下，之后隔六七秒再招呼
    return seg('wait', this.motion === 'quiet' && part === 'wave' ? 'loop' : part, { to: 'W', loop: true, hold: part === 'loop' ? .12 : .3 }); }
  rest(p, calm) { p.beat = (p.beat || 0) + 1; const r = hash(p.id + ':' + p.beat) % 100; let part = r < 34 ? 'blink' : r < 50 && this.motion === 'lively' && !calm ? 'fidget' : 'breath'; const fs = p.S.fidgets; if (fs && part === 'fidget') part = fs[p.trick = ((p.trick ?? r) + 1) % fs.length]; return seg('idle', part, { to: 'N', loop: true, hold: part === 'breath' ? (this.free(p) ? .1 + (r % 5) * .06 : .5 + (r % 7) * .12) : .15 }); }

  // ── 自己过日子：一件接一件，挑没做过的 ──
  live(p, now, busy) {
    for (let guard = 0; guard < 12; guard++) {
      if (!p.todo.length) { p.to = null; p.todo = this.think(p, now, busy); p.fresh = true; }
      const s = p.todo[0];
      if (p.fresh) {      // 一整趟要用的都解好了再动身，免得半路卡住；趁着歇气的工夫解
        const need = [...new Set(p.todo.filter(s => s.clip).map(s => s.clip))].filter(c => !this.clip(c, p.S.who) && !this.bad(c, p.S.who)); if (!need.length) p.fresh = false; else if (!(s && s.clip === 'idle' && s.loop && p.node === 'N')) { const f = this.filler(p); if (f) return f; } } if (s.at && s.at !== p.node) { const r = this.road(p, s.at); if (r) return r; p.todo = []; continue; }
      p.todo.shift(); if (s.run) { if (s.run(p) === false) p.todo = []; p.fresh = p.todo.length > 0; continue; } if (!s.clip && !s.gap) continue; return { ...s, to: s.to ?? p.node };
    }
    return this.filler(p) ?? this.rest(p, true);
  }
  filler(p) { const own = this.habit(p).rests?.[p.node]; if (own) return { ...own, to: p.node, loop: true }; return p.node === 'N' ? seg('idle', 'blink', { to: 'N', loop: true, hold: .1 }) : p.node === 'B' ? seg('busy', 'loop', { to: 'B', loop: true, k: 0 }) : p.node === 'Z' ? seg('nap', 'loop', { to: 'Z', loop: true, upto: 2 }) : p.node === 'E' ? seg('peep', 'loop', { to: 'E', loop: true, k: 0 }) : null; }
  think(p, now, busy) {
    if (p.lost) { if (p.node === 'U') return [{ at: 'N' }]; p.lost = false; }      // 潜着的时候宽窄变了，安排作废：先就地冒头再排下一件，不然它露头的地方没人替它占着
    if (p.bow?.on) return this.habit(p).duck.call(this, p, now);      // 有人要从头顶过
    if (p.near) return this.greet(p, now, busy);
    const H = this.habit(p); if (H.at && !H.at.includes(p.node)) return [{ at: 'N' }];
    let cards = H.plan.call(this, p, now, busy); if (this.strays(p)) { const back = cards.filter(c => H.walks.includes(c.name)); if (back.length) cards = back; }      // 范围收窄，人在外面了：先走回来，别的以后再说
    const c = deal(cards, p.seen, p.rand);
    if (!c) return this.pause(p, 1, 1); p.seen.push(c.name); if (p.seen.length > 6) p.seen.shift(); return c.play();
  }
  /* 歇一口气：眨个眼，或者喘一下，都不超过一秒半。站着不动最多就这么久 */
  pause(p, least, most) { const n = least + Math.floor(p.rand() * (most - least + 1)); return Array.from({ length: n }, () => ({ at: 'N', ...(p.rand() < .45 ? seg('idle', 'blink', { to: 'N', loop: true, hold: .2 + p.rand() * .3 }) : seg('idle', 'breath', { to: 'N', loop: true, rate: 1.5 })) })); }
  /* 谁在哪一带活动 */
  lane(p) { return this.habit(p)?.lane?.call(this, p) ?? this.bays; }
  /* 挑一趟。人在范围外面时只往里走，一趟走进去 */
  trip(p, way, dir) {
    const far = this.outside(p.x); if (far <= (this.habit(p).grips ? .5 : EDGE) || way.over) return trip(p, this.others(p), this.lane(p), way, p.rand, dir);
    const [a, b] = this.bays.reduce((m, n) => this.outside(p.x, [n]) < this.outside(p.x, [m]) ? n : m);
    return trip(p, this.others(p), [[Math.min(a, p.x), Math.max(b, p.x)]], { ...way, min: Math.max(way.min ?? 0, far), max: Math.max(way.max ?? Infinity, far + 1.3 * (way.step || 40)) }, p.rand, p.x < a ? 1 : -1);
  }
  /* 往 d 那边，离别人、离边上还有多远 */
  room(p, d) { for (const [a, b] of free(p, this.others(p), this.bays)) if (p.x >= a - 1 && p.x <= b + 1) return Math.max(0, d > 0 ? b - p.x : p.x - a); return 0; }
  /* 占住这一路，别人就不往这边来 */
  claim(p, t, dives = false) { p.to = t.to; p.dives = dives; p.home = false; p.asked = ++this.turn; }
  face(p, dir) { return p.dir === dir ? [] : [{ at: 'N' }, { run: () => { p.dir = dir; } }]; }

  /* 鼠标来了：停下来看着他，招呼一声；还不走就一直陪着 */
  greet(p, now, busy) { const fresh = now - (p.met ?? -99) > 22; p.awake = now; return this.habit(p).greet.call(this, p, now, busy, fresh); }
  /* 鼠标在哪；null 是走开了 */
  point(at) { this.mouse = at; let hit = false; for (const p of this.pets.values()) hit = this.feel(p) || hit; return hit; }
  feel(p) {
    const at = this.mouse, was = p.near; if (!at || !this.free(p) || p.want === 'waiting' || p.want === 'leave') { p.near = 0; return Boolean(was); }
    const d = Math.min(Math.abs(at.x - p.x), Math.abs(at.x - p.x - p.out)), h = at.y - p.y; if (d < 230 && this.meta('hi', p.S.who)) this.clip('hi', p.S.who);      // 往这边来了，先把招手那段解好
    const in_ = d < (was ? FAR : NEAR) && h > (was ? -130 : -104) && h < 46; p.near = in_ ? was || Math.sign(at.x - p.x) || 1 : 0;
    if (p.near && !was && !(p.seg && p.seg.clip === 'hi')) { p.halt = true; this.stay(p); } return Boolean(p.near) !== Boolean(was);
  }

  // ── 走到这一刻 ──
  fps(s) { const m = s.c.m; return ((m.fps && (m.fps[s.part] || m.fps.all)) || 12) * (s.rate || 1) * (s.rush ? (typeof s.rush === 'number' ? s.rush : s.part === 'breath' ? 5 : s.clip === 'wait' || s.clip === 'busy' ? 2 : 1.6) : 1); }
  /* 加快或放慢，已经演到哪还在哪 */
  haste(s, now, rush) { if (!s.c || s.rush === rush) return; const k = Math.min(s.n, (now - s.t) * this.fps(s)); s.rush = rush; s.t = now - k / this.fps(s); }
  hurry(p, now) {
    if (p.gone && p.want === 'leave' && this.shifted === this.last) { this.exit(p); return; }      // 变窄了放不下：别演退场了，不然会压在别人身上
    const s = p.seg; if (p.want !== 'busy' && p.want !== 'idle') p.bow = null; this.stay(p); p.hot = p.want === 'waiting' && this.free(p); p.awake = now;
    if (!s || !s.c) return; if (p.hot) return; if (s.loop) this.haste(s, now, true); else if (this.rich(p) && p.node !== 'off' && s.clip !== 'done') this.haste(s, now, 1.5);
  }
  cut(p, s, k) { const all = this.habit(p)?.cuts, list = all && (all[s.clip + '/' + s.part] || all[s.clip + '/']); if (!list) return null; const u = ((s.rev ? s.n - 1 - k : k) + (s.from || 0) + .5) / s.whole; for (const [a, b, n] of list) if (u >= a && u <= b) return n; return null; }
  show(p, c, f, x, o = {}) { this.foot(p); return { p, c, f, x, y: p.y, up: p.rose || 0, tilt: this.habit(p)?.slopes ? p.tilt : 0, dir: this.flips(p, c) ? p.dir : 0, a: 1, ...o }; }
  /* 这一刻画什么。返回 { shows, next } ；退场了返回 null */
  step(p, now) {
    this.last = now; this.habit(p)?.tick?.call(this, p, now);
    if (p.after) { if (this.pets.has(p.after)) return null; p.after = null; }
    const dt = Math.min(.12, Math.max(0, now - (p.at ?? now))); p.at = now; const who = p.S.who;
    if (p.pin) { const c = this.clip(p.pin[0], who); if (!c) return null; const f = p.pin[1] === 'best' ? c.m.best || 0 : Math.min(p.pin[1], c.m.sizes.length - 1); p.lamp = c.m.lit ? c.m.lit[f] : 0; return { shows: [this.show(p, c, f, p.x)], next: Infinity }; }
    if (this.still) { const over = p.since + 3; if (p.want === 'done' && !p.stay && now >= over) { this.exit(p); return null; } const nm = p.want === 'done' && p.self && now >= over ? 'idle' : { waiting: 'wait', busy: 'busy', done: 'done', enter: 'idle', idle: 'idle' }[p.want] || (p.want === 'leave' ? null : 'idle'); if (!nm) { this.exit(p); return null; }
      const c = this.clip(nm, who) || (p.want === 'waiting' ? null : this.clip('idle', who)); if (!c) return null; p.node = 'N'; p.seg = null; this.stay(p); p.v = 0; p.lift = p.rose = 0; p.out = 0; p.dir = this.habit(p)?.mirror ? this.sun : 1; this.foot(p); p.ghost = null; const f = c.m.best ?? 0; p.lamp = c.m.lit ? c.m.lit[f] : 0; return { shows: [this.show(p, c, f, p.x)], next: p.want === 'done' && now < over ? over : Infinity }; }
    this.feel(p);
    if (p.want === 'busy' && this.free(p)) { for (const c of ['wait', ...this.habit(p).ready ?? []]) this.clip(c, who); }      // 忙着的随时可能要等人：举灯那段先解好备着，别到时候现解
    for (let guard = 0; guard < 8; guard++) {
      let s = p.seg;
      if (!s) {
        s = p.held ?? this.next(p, now); p.held = null; if (!s || s.gone) { this.exit(p); return null; } s.src = p.node; s.quick = p.rushed; p.rushed = false;
        const from = p.over && now - p.over < .2 ? p.over : now; if (s.gap) { p.seg = { ...s, key: s.key || 'x', t: from, x0: p[s.key || 'x'], x1: s.aim(), to: 'U' }; p.over = 0; continue; }
        const c = this.clip(s.clip, who); if (!c && this.bad(s.clip, who)) { p.node = s.to === 'J' ? 'N' : s.to; if (s.end) { this.exit(p); return null; } if (s.loop) return null; continue; }
        if (!c) { p.held = s; return p.last ? { shows: p.last, next: now + .1 } : null; }      // 还没解好：先停在这一张，别把这段跳过去
        const all = (c.m.seg && c.m.seg[s.part]) || c.m.sizes.map((_, i) => i); s.c = c; s.t = from; s.whole = all.length; s.fs = all.slice(s.from || 0, s.upto); s.n = s.fs.length; s.key = p.S.life === 'crab' && s.clip === 'peep' ? 'out' : 'x'; s.x0 = p[s.key]; s.go = !s.rev && this.free(p) && c.m.go && c.m.go[s.part]; if (s.go) p.home = false; p.seg = s; if (!c.m.alt && s.key === 'x' && !this.habit(p)?.turns) p.dir = 1; if (this.habit(p)?.grips) p.v = 0;      // 爪子扣着、脚踩着的，收了劲就停，不往前滑
      }
      const end = () => { p.node = s.to; p.jump = s.jump; if (s.sets !== undefined) p.out = s.sets; if (s.to === 'N') p.out = 0; if (s.to === 'W') p.v = 0; p.over = s.t + s.total; p.seg = null; };
      if (s.gap) {        // 水下赶路，看不见
        const air = this.habit(p).air; if (air && (p.hot || p.near) && s.h0 == null) { const to = spot(p.x + p.dir * 14, p, this.others(p), this.bays) ?? p.x; Object.assign(s, { t: now, x0: p.x, x1: to, gap: .16, h0: p.lift }); if (p.to != null) p.to = to; }      // 化成一滴墨正飞着：就近落下来
        s.total = !air && (p.hot || p.near) ? Math.min(s.gap, .12) : s.gap; const e = (now - s.t) / s.total; if (!air && (p.hot || p.near)) s.x1 = s.key === 'x' ? p[s.key] : s.x1; if (e >= 1) {
          if (s.key === 'x' && this.bays) {      // 冒头之前看一眼：原来说好的地方要是还有人，先在水下等等；等不来，或者急着举灯，就换个空的地方
            const to = p.to ?? s.x1; if (this.clash(p, to)) { if (!p.hot && now - s.t < s.total + 2.5) { p.x = s.x1; return { shows: [], next: now + 1 / 12 }; } const x = spot(to, p, this.others(p), this.bays) ?? to; s.x1 += x - to; if (p.to != null) p.to = x; } }
          p[s.key] = s.x1; if (air) { p.lift = 0; p.splat = 1.15; } end(); continue; }
        if (air) { p.x = s.x0 + (s.x1 - s.x0) * e; p.v = 0; p.lamp = 0; p.ghost = null; const show = air.call(this, p, s, e); p.last = [show]; return { shows: [show], next: now + 1 / 24 }; }
        p[s.key] = s.x0 + (s.x1 - s.x0) * e * e * (3 - 2 * e); p.v = 0; p.lamp = 0; p.ghost = null; const shows = this.log(p, now); const nose = p.S.life === 'seal' ? p.px * p.dir * (1.1 * (1 - e) + (s.lead ?? 0) * e) : 0; shows.push({ p, x: (s.key === 'x' ? p.x : p.x + p.out) + nose, y: p.y, under: Math.sign(s.x1 - s.x0) || p.dir }); p.last = shows; return { shows, next: now + 1 / 12, quick: false };
      }
      const c = this.clip(s.clip, who); if (!c) { p.seg = null; continue; }
      let fps = this.fps(s), e = Math.max(0, now - s.t); const k0 = Math.min(s.n - 1, Math.max(0, Math.floor(e * fps + 1e-4)));
      if (p.halt || p.hot && p.want === 'waiting' && s.to !== 'W' && s.to !== 'J') {     // 鼠标来了，或者急着去举灯：能停就停，两张叠一下换过去；停不住就赶紧演完
        const easy = this.habit(p)?.easy?.(s) || s.go && s.clip !== 'row' || s.part === 'breath' || s.part === 'blink' || s.clip === 'nap' && s.part === 'loop', at = p.hot || easy ? this.cut(p, s, k0) : null;
        if (at && !(s.quick && at === s.src)) { p.ghost = k0 > 0 && at !== 'U' && !p.hot && !this.habit(p)?.crisp ? { shows: p.last, t: now } : null;      // 急着举灯时直接换过去：姿势差得远，叠着会有两双眼睛
          if (s.sets !== undefined && at === 'U') p.out = s.sets; if (at === 'N') p.out = 0; p.node = at; p.seg = null; p.halt = false; p.over = 0; p.rushed = p.hot; this.stay(p); continue; }
        const skip = this.habit(p)?.skips?.[s.clip + '/' + s.part]; if (skip > k0) s.t = now - skip / this.fps(s); else if (!s.quick) this.haste(s, now, 1.7); p.halt = false; fps = this.fps(s); e = Math.max(0, now - s.t);
      }
      const dur = s.n / fps, total = s.total = dur + (s.rush ? 0 : s.hold || 0), sg = this.flips(p, c) ? p.dir : 1, far = at => { const f = Math.min(s.go.length - 1, at), i = Math.min(s.go.length - 2, Math.floor(f)); return (s.go[i] + (s.go[i + 1] - s.go[i]) * (f - i) - s.go[s.from || 0]) * (s.k ?? 1) * p.px * sg; };
      if (e >= total - 1e-4) { if (s.go) p[s.key] = s.x0 + far(s.n + (s.from || 0)); end(); if (s.end) { if (p.want === 'leave' || p.want === 'done') { this.exit(p); return null; } p.node = 'off'; } continue; }      // 走到一半又有活干了：重新冒头
      if (s.go) s.x1 = s.x0 + far(s.n + (s.from || 0));
      // plant：位移一格一格跟着画走，踩住的脚不滑
      const k = Math.min(s.n - 1, Math.floor(e * fps + 1e-4)), f = s.fs[s.rev ? s.n - 1 - k : k]; p.lamp = c.m.lit ? c.m.lit[f] : 0; p.lift = c.m.up ? c.m.up[f] * p.px : 0; if (s.rise) { s.peak ??= Math.max(...s.fs.map(i => c.m.up[i])); if (s.rise === 'on') s.rise = p.high - s.peak * p.px || 0; } p.rose = s.rise ? s.rise * Math.min(1, c.m.up[f] / s.peak) : 0; p.lift += p.rose; p.high = p.lift;      // 从人头顶上过，要比画的再飞高一截；rise 写 'on' 是从上一段的高度接着来
      if (s.go) { const at = (c.m.plant ? k + 1 : Math.min(s.n, e * fps)) + (s.from || 0), x = s.x0 + far(at); s.gone_ = x - s.x0; if (dt > 0) p.v = s.key === 'x' ? (far(at) - far(Math.max(0, at - .5))) * 2 * fps : 0; p[s.key] = x; }
      else if (p.v && s.key === 'x') {      // 收了劲还会滑一小段，滑到别人跟前、水面尽头就停
        const d = Math.sign(p.v); if (s.stop === undefined) s.stop = this.bays ? p.x + d * this.room(p, d) : p.x; p.x += p.v * dt; p.v *= Math.exp(-dt / .24); if ((p.x - s.stop) * d >= 0) { p.x = s.stop; p.v = 0; } if (Math.abs(p.v) < 3) p.v = 0; s.x0 = p.x;
      }
      const eyes = s.clip === 'peep', shows = eyes ? [this.show(p, c, f, p.x + p.out), ...this.log(p, now)] : [this.show(p, c, f, p.x)]; if (!eyes) p.logAt = now; p.last = shows;
      if (p.ghost) { const q = (now - p.ghost.t) / FADE; if (q >= 1 || !p.ghost.shows) p.ghost = null; else { for (const v of shows) v.a = Math.min(1, .35 + q); shows.unshift(...p.ghost.shows.filter(v => v.c).map(v => ({ ...v, x: v.x, a: 1 - q, ghost: true }))); } }
      const fast = Boolean(p.ghost) || Math.abs(p.v) > 24 && !c.m.plant || eyes && Boolean(s.go), quick = fast || !s.loop && fps > (this.habit(p)?.brisk ?? 12);      // fast 真在挪地方；quick 原地演着快动作
      return { shows, next: k >= s.n - 1 && (!s.go || c.m.plant) ? s.t + total : s.t + (k + 1) / fps, quick, fast, slow: s.loop && (s.part === 'breath' || s.clip === 'nap') };
    }
    return p.last ? { shows: p.last, next: now + .1 } : null;
  }
  /* 小螃蟹不在木头上时，木头自己晃 */
  log(p, now) { if (!this.meta('log', p.S.who)) return []; const c = this.clip('log', p.S.who); if (!c) return []; const l = c.m.seg.all; return [{ p, c, f: l[Math.floor((now - (p.logAt ?? now)) * 5) % l.length], x: p.x, y: p.y, dir: 0, a: 1, log: true }]; }
  exit(p) { this.pets.delete(p.id); if (!p.gone) this.left.set(p.id, p.want); }
}
return { Life, hash, seg };
})(globalThis);

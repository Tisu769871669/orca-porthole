// 由 tools/companions.py 从 companions/roam.js 生成，别直接改。
/* 走动的规划：谁能去哪、怎么去、歇够了没有、下一件做什么。只算数，不碰画面，好单独测。
   一只伙伴在这里就是 { x, half, to }：身子中心、半宽、正要去哪（没在走就不写）。单位是 CSS 像素。
   bays 是能待的几段 [左, 右]，已经去掉不能碰的地方。段与段之间、别人头顶脚下，只有 over 的走法（潜、飞、跳）过得去。 */
export const CompanionRoam = (function (G) {
'use strict';
const GAP = 8;
/* 可以重放的随机数 */
function dice(seed) { let a = seed >>> 0; return () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
/* 我的中心能待在哪几段：去掉别人占着的，连同他们正要去的地方 */
function free(me, others, bays) {
  let spans = bays.filter(([a, b]) => b >= a).map(([a, b]) => [a, b]);
  for (const o of others) {
    const far = me.half + o.half + GAP, lo = Math.min(o.x, o.to ?? o.x) - far, hi = Math.max(o.x, o.to ?? o.x) + far;
    spans = spans.flatMap(([a, b]) => hi <= a || lo >= b ? [[a, b]] : [[a, lo], [hi, b]].filter(([p, q]) => q >= p));
  }
  return spans;
}
/* 离 want 最近的空位；一个都没有就是 null */
function spot(want, me, others, bays) {
  let best = null;
  for (const [a, b] of free(me, others, bays)) { const x = Math.min(b, Math.max(a, want)); if (best === null || Math.abs(x - want) < Math.abs(best - want)) best = x; }
  return best;
}
/* 挑一趟。way：{ over 能不能从别人底下（头顶）过, min 至少走多远, max 最多, step 一步多远（没有就随便停）, give 步子能伸缩多少 }
   返回 { to, dir, n 几步, k 步子放大多少 }；没地方走就是 null。dir 可以指定只往哪边 */
function trip(me, others, bays, way, rand, dir = 0) {
  const { min = 0, max = Infinity, step = 0, give = 0 } = way, spans = free(me, others, bays), runs = [];
  for (const [a, b] of spans) {
    if (!way.over && !(me.x >= a - .5 && me.x <= b + .5)) continue;
    for (const d of [1, -1]) {
      if (dir && d !== dir) continue;
      const near = Math.max(min, d > 0 ? a - me.x : me.x - b), far = Math.min(max, d > 0 ? b - me.x : me.x - a);   // 往这边最近、最远能停在哪
      if (far >= near && far > 0) runs.push({ d, near: Math.max(0, near), far });
    }
  }
  if (!runs.length) return null;
  let at = rand() * runs.reduce((s, r) => s + r.far - r.near + 20, 0), run = runs[runs.length - 1];   // 宽敞的那边机会大
  for (const r of runs) { at -= r.far - r.near + 20; if (at < 0) { run = r; break; } }
  if (!step) { const go = run.near + (run.far - run.near) * rand(); return { to: me.x + run.d * go, dir: run.d, n: 1, k: 1, far: go }; }
  const lo = step * (1 - give), hi = step * (1 + give), most = Math.floor(run.far / lo + 1e-6), least = Math.max(1, Math.ceil(run.near / hi - 1e-6));
  if (most < least) return null;
  const n = least + Math.floor(rand() * (Math.min(most, least + 3) - least + 1)), kMin = Math.max(1 - give, run.near / (n * step)), kMax = Math.min(1 + give, run.far / (n * step));
  if (kMin > kMax + 1e-6) return null;
  const k = give ? kMin + (kMax - kMin) * rand() : 1; return { to: me.x + run.d * n * step * k, dir: run.d, n, k, far: n * step * k };
}
/* 下一件做什么：刚做过的不做，前几件里有的少做。seen 是做过的名字，最新的在最后 */
function deal(cards, seen, rand) {
  const list = cards.filter(c => c.w > 0); if (!list.length) return null;
  const w = list.map(c => { const ago = seen.length - 1 - seen.lastIndexOf(c.name); return c.w * (!seen.includes(c.name) ? 1.3 : ago === 0 ? (c.again ?? 0) : ago === 1 ? .35 : ago === 2 ? .7 : 1); }), sum = w.reduce((a, b) => a + b, 0);
  if (sum <= 0) return list[Math.floor(rand() * list.length)];
  let at = rand() * sum; for (let i = 0; i < list.length; i++) { at -= w[i]; if (at < 0) return list[i]; }
  return list[list.length - 1];
}
/* 走走停停：最近半分钟里动得多了，就先歇着，画面才省。别人正动着时画面反正在快画，可以跟着动，但也有个头。
   moving：1 是有谁在挪地方，零点几是只在原地演 */
class Pace {
  constructor(limit = .48, span = 30, most = .58) { Object.assign(this, { limit, span, most, share: 0, last: null, now: false }); }
  tick(now, moving) { this.now = moving > .5; const dt = this.last === null ? 0 : Math.max(0, now - this.last); this.last = now; const q = 1 - Math.exp(-dt / this.span); this.share += (Number(moving) - this.share) * q; }
  get tired() { return this.share > (this.now ? this.most : this.limit); }
}
return { dice, free, spot, trip, deal, Pace, GAP };
})(globalThis);

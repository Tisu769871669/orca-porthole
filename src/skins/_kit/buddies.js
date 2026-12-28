// 三套皮肤共用的伙伴：谁先站哪、能走动的地方有哪几段、名签、点一下过去。
// 演什么、走去哪由 companions/ 的播放模块管，这里只告诉它状态和边界，再让点击区和名签跟着它走。
import { BEAT_MS, beatAt } from '../../shared/beat.mjs';
import { CALM_MS, scaleOf, watchScale } from './board.js';
import { Companions } from './companions.js';

const ABOVE = 132; // 脚下往上留这么高，灯举起来、光晕散开也不出画布
const BELOW = 44;  // 往下留给倒影和影子
const APART = 110; // 两只至少隔这么远
const HAND_MS = 45; // 鼠标动得再快，也只隔这么久看一次离谁近

/** .bin 里前面是说明，后面是一段段视频。 */
function unpack(bytes) {
  const size = new DataView(bytes.buffer, bytes.byteOffset).getUint32(0, true);
  const data = JSON.parse(new TextDecoder().decode(bytes.subarray(4, 4 + size)));
  for (const clip of Object.values(data.clips)) { const [at, length] = clip.data; clip.data = bytes.subarray(4 + size + at, 4 + size + at + length); }
  return data;
}

/**
 * @param skin   播放模块里的名字
 * @param films  { seal: 'seal.bin', … }
 * @param more   换好以后才送到的段落 { seal: 'seal.more.bin', … }，到了才会走动、换花样
 * @param habits 这套皮肤的动物怎么过日子，_kit/habits.*.js 里的；不给就站着不走
 * @param light  光从右边来是 1，左边是 -1
 * @param tone   (天色) => { amb, key }：环境光和主光，线性光的数值；不给就用模块自己的
 * @param stand  (place, level, t) => ({ from, self, top, y(x), side, count })：别的几只从哪开始站、自己站哪、最高的一处脚下、每个 x 脚下多高。
 *   bay：能走到的一整段 [左, 右]，不给就是从 from 到 self；wing：旁边有别人时，左头能再放宽到这里。notch：脚只落在这些刻度上 { at 有一格在哪, gap 一格多宽 }。
 *   要走动的皮肤再给 side：字左边那段空地 [左, 右]，窄得放不下就给 null；count：“还有几个”写在哪，sink 是比脚下低多少。不给 side（undefined）就站着不走
 */
export function buddies({ skin, films, more: later = {}, habits, light, stand, tone = () => null, css = '' }) {
  return {
    slot: 'pane',
    css: `
      .troupe { position: absolute; }
      .troupe.slide { transition: top 1s cubic-bezier(0.16, 1, 0.3, 1); }
      canvas { position: absolute; inset: 0; pointer-events: none; }
      .seat { position: absolute; width: 60px; height: 72px; margin: -66px 0 0 -30px; }
      button { all: unset; position: absolute; inset: 0; border-radius: 50%; pointer-events: auto; cursor: pointer; }
      .seat span, .more { font-size: 12px; line-height: 1.5; white-space: nowrap; }
      .seat span { position: absolute; left: 50%; bottom: calc(100% + 4px); transform: translateX(-50%); max-width: 260px; overflow: hidden; text-overflow: ellipsis; padding: 4px 10px;
        border-radius: var(--round-2); background: var(--surface); border: 1px solid var(--edge); color: var(--ink); opacity: 0; pointer-events: none; transition: opacity var(--time-quick); }
      button:hover + span, button:focus-visible + span { opacity: 1; }
      button:focus-visible { outline: 1.5px solid var(--accent); }
      .more { position: absolute; white-space: nowrap; color: var(--ink-2); font-family: var(--font-number); font-size: 14px; }
      .dots button::after { content: ''; position: absolute; left: 50%; bottom: 8px; width: 8px; height: 8px; margin-left: -4px; border-radius: 50%; background: var(--faint); }
      .dots button[data-state=busy]::after { background: var(--accent); } .dots button[data-state=waiting]::after { background: var(--wait); }
      ${css}
    `,
    mount(ctx, first) {
      const troupe = ctx.el('div.troupe');
      const canvas = ctx.el('canvas', { 'aria-hidden': 'true' });
      const more = ctx.el('span.more');
      troupe.append(canvas, more);
      ctx.root.append(troupe);
      const seats = new Map(); // id → 第几个位置。按编号记，名单换了顺序也不挪窝
      const tags = new Map();  // id → 按钮
      let view = first;
      let stage = null;
      let assets = null;
      let asleep = false;
      let box = null;

      // 下一张什么时候画由播放模块说，落在哪一拍由调度器定，和海面、雾同一帧出。我们睡着时调度器不叫人，它自己画那一张静的。
      let due = null;
      const beat = {
        time: () => beatAt(performance.now()) * BEAT_MS,
        wake(from, fps) {
          if (asleep || ctx.motion === 'still') return false;
          due?.();
          due = ctx.animate(() => { stage.frame(); return false; }, { fps, from });
          return true;
        },
      };

      // 播放模块一上来要解码、编几支小程序，等换皮肤那一下过去再叫它。
      ctx.after(CALM_MS + 60, () => {
        try {
          assets = Object.fromEntries(Object.entries(films).map(([name, file]) => [name, unpack(ctx.bytes(file))]));
          stage = Companions.mount(canvas, { ...beat, assets, habits: habits ?? {}, dpr: scaleOf(ctx), edge: [20, 30], onplace: follow, onerror: (error) => ctx.log(`伙伴的一段动作放不出来：${error.message}`) });
          tell();
          for (const [who, file] of Object.entries(later)) ctx.later(file, (bytes) => stage.add(who, unpack(bytes)));
        } catch (error) {
          ctx.log(`伙伴画不出来，先用小圆点代替：${error.message}`);
          troupe.classList.add('dots');
        }
      });

      /** 小螃蟹有几段动作还没做，先用待机顶着，不然它一忙就不见了。 */
      const stateOf = (one) => {
        const film = assets?.crab;
        if (one.kind !== 'claude' || !one.self || !film) return one.state;
        const clip = { busy: 'busy', done: 'done', waiting: 'wait' }[one.state];
        return clip && !film.clips[clip] ? 'idle' : one.state;
      };

      function motion() {
        if (asleep || ctx.motion === 'still') return 'still';
        if (ctx.motion === 'lively') return 'lively';
        // 安静：这个对话在忙时才动；别人的状态变了，演完那几秒就停在一张好看的，不再重画。
        const self = view.list.find((one) => one.self);
        return astir || (self && self.state !== 'idle') ? 'quiet' : 'still';
      }

      /** 谁的状态变了，安静档里给它几秒钟演完。 */
      let astir = false;
      let hush = null;
      function stir() {
        if (ctx.motion !== 'calm') return;
        astir = true;
        hush?.();
        hush = ctx.after(4500, () => { astir = false; tell(); });
      }

      function tell() {
        if (!stage || !box) return;
        stage.off = false;
        stage.update({
          skin, theme: ctx.sky.scheme, light: { from: light }, tone: tone(ctx.sky), motion: motion(),
          origin: box.left, land: box.land, bays: box.bays, ground: box.bays && ((x) => box.y(x) - box.top), notch: box.notch ?? null, roam: ctx.motion === 'lively' && !asleep,
          list: view.list.filter((one) => seats.has(one.id)).map((one) => ({ id: one.id, state: stateOf(one), kind: one.kind, self: one.self, x: xOf(one), y: box.y(xOf(one)) - box.top })),
        });
        follow(); // 换了对话，自己那只还站在走到的地方：点击区当场跟过去，不等它画下一张
      }

      /** 刚来时站哪；自己会走的，之后以它真在的地方为准。 */
      const xOf = (one) => { const at = seats.get(one.id); return one.self ? box.self : at < box.row ? box.from + at * box.step : (box.side[0] + box.side[1]) / 2; };
      const nowAt = (one) => { const at = box.bays && stage?.where(one.id); return at ? [at.x, at.lift] : [xOf(one), 0]; };

      const crowd = () => Boolean(stage) && [...stage.life.pets.values()].some((pet) => !pet.self);
      /** 有谁还在窄画布装不下的地方：范围已经收窄了，它还没走回来，画布先别收。 */
      const astray = () => Boolean(stage) && [...stage.life.pets.values()].some((pet) => Math.min(pet.x, pet.to ?? pet.x) < box.snug + 60);

      /** 点击区和名签跟着它走。 */
      function follow() {
        if (!box) return;
        // 别的都走光了：范围先收窄；等自己那只也走回来了，画布再收
        if ((box.company && !view.list.some((one) => !one.self) && !crowd()) || (box.spread && !box.company && !astray())) { lay(); tell(); return; }
        for (const one of view.list) {
          const tag = tags.get(one.id);
          if (!tag) continue;
          const [x, lift] = nowAt(one); // 飞起来、跳起来的时候，点击区也跟着离地
          Object.assign(tag.style, { left: `${x - box.left}px`, top: `${box.y(x) - box.top - lift}px` });
        }
      }

      /** 鼠标靠近哪只，哪只就停下来看着他。 */
      let hand = null;
      let frame = null;
      function feel() {
        const at = hand;
        hand = null;
        if (!stage || !box?.bays || asleep || !at) return;
        if (!frame || at.when - frame.when > 900) { const { left, top } = troupe.getBoundingClientRect(); frame = { left, top, when: at.when }; }
        stage.point(at.x - frame.left, at.y - frame.top);
      }
      const page = ctx.root.host.ownerDocument;
      if (Object.keys(later).length) {
        ctx.on(page, 'pointermove', ({ clientX, clientY, timeStamp }) => {
          if (!hand) ctx.after(HAND_MS, feel);
          hand = { x: clientX, y: clientY, when: timeStamp };
        }, { passive: true });
        ctx.on(page.documentElement, 'pointerleave', () => { hand = null; stage?.point(null); });
      }

      /** 位置够站几只就几只，站不下的算进“还有几个”。 */
      function seat() {
        const others = view.list.filter((one) => !one.self);
        for (const id of [...seats.keys()]) if (!view.list.some((one) => one.id === id)) seats.delete(id);
        for (const [id, at] of [...seats]) if (at >= box.room) seats.delete(id);
        for (const one of others) {
          if (seats.has(one.id)) continue;
          const free = [...Array(box.room).keys()].find((at) => ![...seats.entries()].some(([id, used]) => used === at && !view.list.find((item) => item.id === id)?.self));
          if (free !== undefined) seats.set(one.id, free);
        }
        for (const one of view.list) if (one.self) seats.set(one.id, 0);
      }

      function lay() {
        const spot = ctx.place;
        troupe.hidden = !spot.frame;
        if (!spot.frame) { box = null; return; }
        const at = stand(spot, view.level, ctx.t);
        const span = at.self - APART - at.from;
        const row = span < 0 ? 0 : Math.min(3, Math.floor(span / APART) + 1);
        const step = row > 1 ? Math.min(134, span / (row - 1)) : 0;
        const others = view.list.some((one) => !one.self) || crowd(); // 正在离开的也算，别把它截掉
        const side = others ? at.side ?? null : null; // 没有别人时，左边那段用不上
        const room = Math.min(3, row + (side ? 1 : 0));
        const bay = at.bay && [others ? at.wing ?? at.bay[0] : at.bay[0], at.bay[1]];
        const bays = at.side === undefined ? null : [...(side ? [side] : []), bay ?? [Math.min(at.from, at.self), at.self]];
        // 宽高取 4 的倍数：缩放 125%、150% 时正好落在整像素上，画面不糊。
        const four = (v) => Math.ceil(v / 4) * 4;
        // 灯举在左边时，光晕散开也不出画布。没有别人时画布不用铺到左边去，省；自己那只还在那边的，等它走回来再收
        const edge = (wide) => Math.floor((at.bay ? Math.min(at.from, wide ? at.wing ?? at.bay[0] : at.bay[0]) - 64 : (wide && at.side ? at.side[0] : at.from) - 104) / 4) * 4;
        const snug = edge(false);
        box = { ...at, snug };
        const spread = Boolean(at.side || at.wing) && (others || astray());
        const left = edge(spread);
        frame = null;
        const land = `${Math.round(spot.frame.left)} ${Math.round(spot.frame.width)}`; // 输入框没挪、没变宽，就不算窗口变了
        box = { ...at, side, snug, land, company: others, spread, bays, row, room, step, left, top: Math.round(at.top - ABOVE), width: four(Math.max(at.self + 128, (bay?.[1] ?? 0) + 64) - left), height: four(ABOVE + BELOW + (at.deep ?? 0)) };
        Object.assign(troupe.style, { left: `${box.left}px`, top: `${box.top}px`, width: `${box.width}px`, height: `${box.height}px` });
        // 批准、提问的卡片里面什么都不盖，倒影、影子到它上沿外面就切掉
        const over = spot.kind === 'prompt' ? Math.max(0, box.top + box.height - Math.floor(spot.frame.top) + 1) : 0;
        Object.assign(canvas.style, { width: `${box.width}px`, height: `${box.height}px`, clipPath: over ? `inset(0 0 ${over}px)` : '' });
        ctx.headroom(spot.frame.top - at.top + 84);
        seat();
        const shown = view.list.filter((one) => seats.has(one.id));
        for (const [id, tag] of tags) if (!shown.some((one) => one.id === id)) { tag.remove(); tags.delete(id); }
        for (const one of shown) {
          let tag = tags.get(one.id);
          if (!tag) { tag = ctx.el('div.seat', {}, ctx.el('button', { type: 'button' }), ctx.el('span', { 'aria-hidden': 'true' })); ctx.on(tag.firstChild, 'click', () => ctx.do.visit(one.id)); tags.set(one.id, tag); troupe.append(tag); }
          const text = [one.title, one.say].filter(Boolean).join(ctx.t('，', ', '));
          tag.firstChild.dataset.state = one.state;
          tag.lastChild.textContent = text;
          tag.firstChild.setAttribute('aria-label', text);
        }
        follow();
        const hidden = view.more + view.list.length - shown.length;
        const last = shown.filter((one) => !one.self).reduce((most, one) => Math.max(most, xOf(one)), box.from - 100);
        const beside = box.bays ? box.count : Math.min(last + 54, box.self - 74); // 站在最后一只旁边，别挤着自己那只；会到处走的，写在水面下、它们走不到的地方
        more.textContent = hidden > 0 ? (box.bays ? ctx.t(`还有 ${hidden} 个`, `${hidden} more`) : `+${hidden}`) : '';
        Object.assign(more.style, { left: `${beside - box.left}px`, top: `${box.y(beside) - box.top + (box.bays ? box.sink ?? 5 : -26)}px` });
      }

      const place = () => { troupe.classList.remove('slide'); if (stage) stage.opt.dpr = scaleOf(ctx); lay(); tell(); };
      watchScale(ctx, place);

      return {
        update(next, before) {
          const states = (from) => from?.list.map((one) => `${one.id} ${one.state}`).sort().join() ?? '';
          view = next;
          if (states(before) !== states(next)) stir();
          troupe.classList.toggle('slide', Boolean(before) && before.level !== next.level && ctx.motion !== 'still');
          lay();
          tell();
        },
        place,
        recolor: tell,
        // 失焦时停在这一帧，回来接着动；期间谁的状态变了，换成它最好看的一张静态的。
        sleep(value) { asleep = value; if (value) hand = null; if (!stage) return; if (value) stage.point(null); if (value && ctx.motion !== 'still') stage.hold(); else tell(); if (!value) stage.wake(); },
        unmount() { stage?.destroy(); },
      };
    },
  };
}

// 山。山先画成图留着，尺寸、天色变了才重画；雾够不着的上半幅停在那不动，雾走得到的那一截每秒画六次。
// 在想、在写时走得快的只有两滴墨、一笔湿墨，每秒 24 步里只重画它们那一小块，雾留着上一张的。
import { CALM_MS, createBoard, watchScale } from '../../_kit/board.js';
import { createClock, paceOnly } from '../../_kit/clock.js';
import { mix, ss } from '../../_kit/math.js';
import { moveSend } from '../../_kit/orca.js';
import { only, paste } from '../../_kit/patch.js';
import { createPen } from '../../_kit/pen.js';
import { COUNT, HILLS, MIST, hillPlace, inkColors, paper, ridges, seedOf, stillHills } from '../lib/hills.js';
import { palette } from '../lib/palette.js';
import { sealSvg } from '../lib/seal.js';

const FADE_MS = 400;
const THICK = 46;    // 雾有多厚
const REACH = 134;   // 雾往上最多够到雾顶以上这么高
const MISTS = 4;     // 雾几拍画一次：一秒走两个像素，看不出跳
const BEAT = 5.2;    // 一滴墨从落下到干透几秒
const DROPS = [1.9, 4.5]; // 两滴错开半程
const DARKEST = 0.36; // 浅色里近处的山最浓到这：压在上面的侧栏字还看得清

export default {
  slot: 'backdrop',
  css: `
    .ground { position: absolute; inset: 0; background-color: var(--bg); }
    .all { position: absolute; inset: 0; transition: opacity var(--time-calm); }
    .all.faint { opacity: 0.45; }
    canvas { transition: opacity ${FADE_MS}ms linear; }
    .off { opacity: 0; }
    .gone { display: none; }
    .stamp { position: absolute; opacity: 0; transition: opacity var(--time-calm); }
    .stamp.on { opacity: 1; }
    .stamp svg { display: block; width: 100%; height: 100%; }
    .line { position: absolute; width: 2.5px; border-radius: 2px; background: var(--seal); opacity: 0; transition: opacity var(--time-calm); }
    .line.on { opacity: 1; }
  `,

  mount(ctx, first) {
    ctx.hide('window-back', 'chat-back', 'input-back', 'input-frame');
    const ground = ctx.el('div.ground');
    const all = ctx.el('div.all');
    ctx.root.append(ground, all);
    const cold = createBoard(ctx, '2d', all);
    const high = createBoard(ctx, '2d', all);
    const low = createBoard(ctx, 'webgl', all);
    for (const board of [high, low]) board.node.classList.add('off');
    const wait = ctx.el('div.stamp');
    wait.innerHTML = sealSvg('wait', { solid: false });
    const line = ctx.el('div.line');
    all.append(wait, line);
    const pen = createPen(ctx, { hills: HILLS, mist: MIST }, low.node, { onlost: sink });
    let view = first;
    let colors = palette(ctx.sky);
    let where = null;
    let shape = '';      // 山现在画的是哪种尺寸、哪种天色
    let data = null;
    let live = false;
    let cut = 0;         // 上下两截从哪分开
    let stale = true;
    let run = 0.55;
    let whole = -1;      // 雾上次是第几格画的
    let held = 0;        // 那时是几点：中间那几张雾停在这一刻，边上才接得上
    let tip = 0;         // 笔锋上次写到哪
    let sliding = false; // 上一张还在滑：到位的那张也要整幅画

    const aims = () => ({ think: Number(view.now === 'think'), write: Number(view.now === 'write'), wait: Number(view.now === 'wait'), fail: view.now === 'fail' ? (view.button === 'send' ? 0.2 : 1) : 0, use: (view.level ?? 0) / 100 });
    const rest = () => {
      if (!live || !where) return 0;
      if (view.now === 'write') return 24;
      if (view.now === 'think') return Math.min(...DROPS.map((offset) => ((clock.time + offset) % BEAT) / BEAT)) < 0.12 ? 24 : 12; // 墨刚落下那半秒长得快，后面慢慢晕，12 步就够
      return ctx.motion === 'calm' ? 0 : 6; // 雾走得慢，一秒六次就看不出跳
    };
    const clock = createClock(ctx, { aims, rest, draw: paint, tau: { use: 0.4, think: 0.3 }, busyFps: 24 });
    const busy = () => clock.now.think > 0 || clock.now.write > 0 || view.now === 'think' || view.now === 'write';

    /** 两滴墨轮着落：落在哪、多大、多浓。 */
    function drop(offset) {
      const t = clock.time + offset;
      const n = Math.floor(t / BEAT);
      const u = (t % BEAT) / BEAT;
      return [where.left + where.wide * ((n % 2 ? 0.76 : 0.46) + 0.12 * seedOf(n * 3.1 + offset)), where.base + 6 - 20 * seedOf(n * 7.7 + offset) - where.top, (10 + 58 * (1 - Math.exp(-u * 3.1))) * where.k, clock.now.think * (colors.dark ? 1 : 0.8) * ss(0, 0.05, u) * (1 - ss(0.5, 1, u))];
    }

    /** 写到哪了。 */
    const nib = () => where.left - 20 + (where.seal.x - where.left) * run;

    function values(from, mist = clock.time) {
      const { now } = clock;
      return {
        Z: 'ridge', A1: 'one', A2: 'two', HB: Math.round((where.bottom - where.top) * low.scale), Y0: from - where.top, T: mist,
        F: [where.mist - where.top, THICK, nib(), 0], M: [now.think, now.write, now.wait, now.fail],
        D1: drop(DROPS[0]), D2: drop(DROPS[1]), SL: [where.seal.x, where.seal.y - where.top, colors.dark ? 1 : DARKEST, 0], ...inkColors(colors),
      };
    }

    /** 尺寸或天色变了，重新算山脊、把山画成图。 */
    function prepare() {
      const key = JSON.stringify([where.left, where.wide, where.base, where.side, where.width, where.bottom, where.top, cold.scale, colors.g, colors.dark]);
      if (key === shape && (!live || pen.has('one'))) return;
      shape = key;
      stale = true;
      data = ridges(where).map((y) => (y > 9000 ? y : y - where.top));
      if (!live) { drawCold(); return; }
      pen.texture('ridge', data, COUNT, 4);
      pen.bake(['one', 'two'], 'hills', where.width, where.bottom - where.top, low.scale, { Z: 'ridge', GOLD: colors.g.gold, DK: colors.dark });
    }

    function drawCold() {
      if (!data) return;
      stillHills(cold.wipe(), cold.width, cold.height, data, colors, { mist: where.mist - where.top, cap: colors.dark ? 1 : DARKEST });
    }

    /** 走得快的那几块（下半幅里的位置）：两滴墨，或者笔锋和它身后还没干的一段。 */
    function wet() {
      const up = where.top - low.y;
      if (view.now === 'think') return DROPS.map(drop).filter((ink) => ink[3] > 0.001).map(([x, y, r]) => [x - 2.2 * r, y + up - 1.52 * r, x + 2.2 * r, y + up + 1.52 * r]);
      const was = tip;
      tip = nib();
      if (Math.abs(tip - was) > 60) return null; // 从右边回到左边那一下，整幅画
      return [[Math.min(was, tip) - 360, where.base - 44 * where.k + up - where.top, Math.max(was, tip) + 40, where.mist + THICK + 34 + up - where.top]];
    }

    function paint(dt, beat = null) {
      if (!where) return;
      run = (run + dt * (view.flow ?? 0.5) * 0.3) % 1.12;
      if (clock.moving || where.used !== clock.now.use) { where = { ...hillPlace(ctx.place, clock.now.use), used: clock.now.use }; where.top = cold.y; split(); }
      if (!live) return;
      const turn = beat === null ? -1 : Math.floor(beat / MISTS);
      const boxes = busy() ? wet() : null;
      const full = stale || sliding || clock.moving || turn < 0 || turn !== whole || !boxes;
      sliding = clock.moving;
      if (stale) { // 上半幅：雾够不着，只在变了的时候画
        stale = false;
        if (high.height > 2) paste(pen, high, 'mist', where.width, values(high.y));
      }
      if (full) { whole = turn; held = clock.time; }
      pen.draw('mist', where.width, low.height, low.scale, values(low.y, held), { go: only(full ? null : boxes, low.scale) });
    }

    /** 雾和湿墨够得到哪，下半幅就从哪开始。 */
    function split() {
      const idle = where.mist - REACH;
      const next = cold.snap(Math.max(where.top + 4, busy() || clock.now.fail > 0 ? Math.min(idle, where.base - 112) : idle));
      if (Math.abs(next - cut) < 2 && low.width === where.width) return;
      cut = next;
      high.fit(0, where.top, where.width, cut - where.top);
      low.fit(0, high.y + high.height, where.width, where.bottom - high.y - high.height);
      stale = true;
    }

    function lay() {
      const spot = ctx.place;
      where = spot.frame ? { ...hillPlace(spot, clock.now.use), used: clock.now.use } : null;
      all.hidden = !where;
      if (!where) return;
      const { pane, frame, chat } = spot;
      all.classList.toggle('faint', Boolean(chat) && pane.height - chat.top - chat.height > pane.height * 0.25);
      if (cold.fit(0, where.top, where.width, where.bottom - where.top)) shape = '';
      where.top = cold.y;
      cut = 0;
      split();
      prepare();
      const { x, y, size } = where.seal;
      Object.assign(wait.style, { left: `${x - size / 2}px`, top: `${y - size / 2}px`, width: `${size}px`, height: `${size}px` });
      wait.classList.toggle('on', where.asking);
      line.classList.toggle('on', where.asking && view.now === 'wait');
      Object.assign(line.style, { left: `${frame.left - 4}px`, top: `${frame.top + 9}px`, height: `${frame.height - 18}px` });
      moveSend(ctx, where.aim.x, where.aim.y, where.inset);
      ctx.headroom(frame.top - where.base + 46);
    }

    function ask() { ground.style.backgroundImage = `url(${paper(ctx.root.host.ownerDocument, colors)})`; }

    function watch() {
      if (live || pen.failed('hills') || pen.failed('mist')) return;
      if (![pen.ready('hills'), pen.ready('mist')].every(Boolean)) { ctx.after(pen.lost ? 1000 : 80, watch); return; }
      live = true;
      if (where) { shape = ''; prepare(); clock.poke(); paint(0); }
      for (const board of [high, low]) board.node.classList.remove('off');
      ctx.after(60, () => cold.node.classList.toggle('off', live));
      ctx.after(FADE_MS + 120, () => cold.node.classList.toggle('gone', live)); // 用不着了，留着也要跟着合成
    }

    /** 显卡把画布收走了：换回静态的山，等它回来。 */
    function sink() {
      live = false;
      for (const board of [high, low]) board.node.classList.add('off');
      cold.node.classList.remove('off', 'gone');
      drawCold();
      ctx.after(1000, watch);
    }

    const place = () => { lay(); if (!clock.poke()) paint(0); };
    ask();
    lay();
    clock.poke({ snap: true });
    ctx.after(CALM_MS, watch);
    watchScale(ctx, place);

    return {
      update(next, before) {
        view = next;
        if (!before || paceOnly(before, next)) return; // 头一次的内容挂上时已经画了
        stale = true;
        lay();
        if (!clock.poke()) paint(0);
      },
      place,
      recolor() { colors = palette(ctx.sky); ask(); if (where) { prepare(); if (!live) drawCold(); paint(0); } },
      sleep(value) { stale = true; clock.sleep(value); },
      unmount() { pen.dispose(); for (const board of [cold, high, low]) board.drop(); },
    };
  },
};

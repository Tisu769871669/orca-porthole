// 海。两张画布：air 是天，状态变了才重画；water 是海平线往下那一条，整块不透明，每秒画 12 次。
// 在想、在写时走得快的只有水下那团光、那道浪头，所以每秒 24 次里隔一次只重画它们那一小块，水波留着上一张的。
import { CALM_MS, createBoard, watchScale } from '../../_kit/board.js';
import { createClock, paceOnly } from '../../_kit/clock.js';
import { mix, rgb } from '../../_kit/math.js';
import { moveSend } from '../../_kit/orca.js';
import { only, paste } from '../../_kit/patch.js';
import { createPen } from '../../_kit/pen.js';
import { palette } from '../lib/palette.js';
import { RISE, SEA, seaColors, seaPlace, stillSea } from '../lib/sea.js';
import { STAR_PATH } from '../lib/star.js';

const TALL = 430;      // 天从海平线往上最多画这么高，再往上就是底色
const FADE_MS = 350;   // 着色器编好以后，从静态图换过去的时间
const DONE_MS = 3200;  // 做完那一下亮多久
const WAVES = 2;       // 整片水几拍画一次
const STEP = 16;       // 水面的画布按这么高一格一格地长，上下文涨一点不用换大小

export default {
  slot: 'backdrop', // 从侧栏、状态栏底下穿过去；几个对话并排时，不是最大的那个自动只铺自己那一块
  css: `
    .ground { position: absolute; inset: 0; background: var(--bg); }
    .all { position: absolute; inset: 0; transition: opacity var(--time-calm); }
    .all.faint { opacity: 0.45; }
    .water { opacity: 0; }
    .water.on { opacity: 1; transition: opacity ${FADE_MS}ms linear; }
    .beacon { position: absolute; width: 56px; height: 56px; margin: -28px 0 0 -28px; opacity: 0; transition: opacity var(--time-calm); }
    .beacon.on { opacity: 1; }
    .beacon path { fill: var(--bg); fill-opacity: 0.55; stroke: var(--lamp); stroke-width: 1.7; stroke-linejoin: round; }
    .ember { position: absolute; height: 2px; border-radius: 2px; opacity: 0; transition: opacity var(--time-calm);
      background: linear-gradient(90deg, transparent, var(--lamp) 25% 75%, transparent); box-shadow: 0 2px 12px 1px color-mix(in srgb, var(--lamp) 55%, transparent); }
    .ember.on { opacity: 1; }
  `,

  mount(ctx, first) {
    ctx.hide('window-back', 'chat-back', 'input-back', 'input-frame');
    const beacon = ctx.el('div.beacon');
    beacon.innerHTML = `<svg viewBox="-28 -28 56 56" width="56" height="56"><path d="${STAR_PATH.hollow}"/></svg>`;
    const ember = ctx.el('div.ember');
    const all = ctx.el('div.all');
    ctx.root.append(ctx.el('div.ground'), all);
    const air = createBoard(ctx, '2d', all);
    const water = createBoard(ctx, 'webgl', all);
    const pole = createBoard(ctx, '2d', all);
    water.node.classList.add('water');
    all.append(beacon, ember);
    const pen = createPen(ctx, { sea: SEA }, water.node, { solid: true, onlost: sink });
    let view = first;
    let colors = palette(ctx.sky);
    let where = null;
    let run = 0.62;        // 浪头走到哪
    let shone = false;     // 做完那一下还亮着
    let live = false;      // 着色器编好了，正在用它画
    let over = false;      // 水面已经整个盖上来，air 不用再垫到它底下
    let stale = true;      // air 要重画
    let whole = -1;        // 整片水上次是第几格画的
    let held = 0;          // 那时是几点：中间那几张水波停在这一刻，边上才接得上
    let lit = null;        // 光上次画在哪一块

    const aims = () => ({
      think: Number(view.now === 'think'), write: Number(view.now === 'write'), wait: Number(view.now === 'wait'), fail: view.now === 'fail' ? (view.button === 'send' ? 0.15 : 1) : 0, // 有字要发了，红就退到只剩一丝
     
      done: Number(shone), ready: Number(view.button === 'send'), use: (view.level ?? 0) / 100,
    });
    const swim = () => clock.time * 0.62 + 0.9;
    const rest = () => {
      const calm = ctx.motion === 'calm';
      if (!live || !where) return 0;
      if (view.now === 'write') return 24;
      if (view.now === 'think') return Math.abs(Math.sin(swim())) < 0.5 ? 12 : 24; // 光游到两头时慢，12 步就够；一步最多跨 7 个像素
      return calm ? 0 : 12;
    };
    const clock = createClock(ctx, { aims, rest, draw: paint, tau: { use: 0.4 }, busyFps: 24 });

    /** 水下那团光、浪头，现在走到哪。 */
    const lights = () => [mix(where.left + 40, where.star - 90, 0.5 - 0.5 * Math.cos(swim())), where.left - 60 + (where.star - where.left + 40) * run];

    /** 水面这一刻的全部数。from 是画布上沿在对话区里的高度，waves 是水波停在哪一刻。 */
    function values(from, waves = clock.time) {
      const now = clock.now;
      return {
        T: waves, Y0: from,
        H: [where.line, where.star, Math.max(now.ready, now.wait * 0.34, now.write * 0.35, now.think * 0.25), now.fail],
        M: [now.think, now.write, now.wait, now.done],
        A: [...lights(), where.left, where.star],
        QZ: [where.left, where.right, ...where.text], ...seaColors(colors),
      };
    }

    /** 光照得到哪一块（画布里的位置）。再往外，隔一拍的差别不到一级。 */
    function reach() {
      const [ray, wave] = lights();
      const y = where.line - water.y;
      return view.now === 'write' ? [wave - 380, y - 6, wave + 60, y + 114] : [ray - 300, y - 6, ray + 300, y + 70];
    }

    /** 水面。垫着底色画，整块不透明。 */
    const sea = (waves, boxes) => pen.draw('sea', water.width, water.height, water.scale, { ...values(water.y, waves), base: [...rgb(colors.bg), 1] }, { go: only(boxes, water.scale) });

    function paint(dt, beat = null) {
      if (!where) return;
      run = (run + dt * (view.flow ?? 0.5) * 0.4) % 1.25;
      if (where.used !== clock.now.use) lay();
      const turn = beat === null ? -1 : Math.floor(beat / WAVES);
      let full = stale || clock.moving || turn < 0 || turn !== whole;
      if (stale || clock.moving) paintAir();
      if (!live) return;
      const now = reach();
      const box = lit && [Math.min(lit[0], now[0]), now[1], Math.max(lit[2], now[2]), now[3]];
      lit = now;
      full ||= !box || box[2] - box[0] > 760; // 浪头从右边回到左边那一下，两头隔得远，也整片画
      if (full) { whole = turn; held = clock.time; }
      sea(held, full ? null : [box]);
    }

    function paintAir() {
      if (live) {
        paste(pen, air, 'sea', air.width, values(air.y));
      } else {
        const g = air.wipe();
        g.save();
        g.translate(0, -air.y);
        const now = clock.now;
        stillSea(g, air.width, where.height, { line: where.line, star: where.star, ready: Math.max(now.ready, now.wait * 0.34), fail: now.fail, wait: now.wait }, colors);
        g.restore();
        g.globalCompositeOperation = 'destination-in'; // 最上面 60 像素化进底色
        const fade = g.createLinearGradient(0, 0, 0, 60);
        fade.addColorStop(0, 'rgb(0 0 0 / 0)');
        fade.addColorStop(1, 'rgb(0 0 0 / 1)');
        g.fillStyle = fade;
        g.fillRect(0, 0, air.width, air.height);
        g.globalCompositeOperation = 'source-over';
      }
      stale = clock.moving;
    }

    /** 海面高低变了，或者输入框变了：每样东西重新摆。 */
    function lay() {
      const spot = ctx.place;
      where = spot.frame ? { ...seaPlace(spot, clock.now.use), used: clock.now.use } : null;
      for (const node of [air.node, water.node, pole.node]) node.style.display = where ? '' : 'none';
      beacon.classList.toggle('on', Boolean(where) && spot.kind === 'prompt');
      ember.classList.toggle('on', Boolean(where) && spot.kind === 'prompt' && view.now === 'wait');
      if (!where) return;
      const { pane, frame, chat } = spot;
      all.classList.toggle('faint', Boolean(chat) && pane.height - chat.top - chat.height > pane.height * 0.25); // 对话被上下拆开，海平线跑到窗口中间了，画淡一点
      const top = Math.max(0, pane.height - TALL - Math.max(0, frame.height - 96));
      const shore = Math.max(0, Math.floor((where.line - 4) / STEP) * STEP);
      if (air.fit(0, top, pane.width, (over ? Math.min(pane.height, shore + 2) : pane.height) - top)) stale = true;
      where.line = air.snap(where.line);
      if (water.fit(0, shore, pane.width, pane.height - shore)) stale = true; // 换了大小就空了，叫 lay 的人要马上接着画
      Object.assign(beacon.style, { left: `${where.star}px`, top: `${where.line}px` });
      Object.assign(ember.style, { left: `${frame.left + 14}px`, width: `${frame.width - 28}px`, top: `${frame.top + frame.height - 1}px` });
      drawPole();
      // 星坐在海平线上；正文让到星芒以上。
      moveSend(ctx, where.aim, where.line);
      ctx.headroom(where.calm - where.line + 48);
    }

    /** 验潮杆：一格两成半，水淹到哪格就用到哪。琥珀色那格是该压缩的位置，平时暗着。读不到就只剩杆子。 */
    function drawPole() {
      const at = (use) => pole.snap(where.calm - use * RISE - pole.y);
      pole.fit(where.left - 17, where.calm - RISE - 3, 13, RISE + 7);
      const g = pole.wipe();
      const hair = pole.hair;
      const known = view.level !== null;
      g.fillStyle = colors.text2;
      g.globalAlpha = known ? 0.55 : 0.4;
      g.fillRect(1, at(1), hair, at(0) - at(1) + hair);
      for (const use of [0, 0.25, 0.5, 0.75, 0.8, 1]) {
        const mark = use === 0.8;
        g.fillStyle = mark ? colors.g.lamp : colors.text2;
        g.globalAlpha = mark ? (view.full ? 1 : 0.45) : !known || at(use) > at(clock.now.use) ? 0.4 : 0.75;
        g.fillRect(1, at(use), use % 0.5 ? (mark ? 9 : 5) : 9, mark ? hair * 2 : hair);
      }
      if (!known) return;
      g.fillStyle = view.full ? colors.g.lamp : colors.accent;
      g.globalAlpha = 0.95;
      g.fillRect(0, at(clock.now.use), 3, at(0) - at(clock.now.use) + hair);
    }

    /** 后台在编着色器：编好那一刻先把水画好，再淡入盖过静态图。盖严了，底下那截天就收掉。 */
    function watch() {
      if (live || pen.failed('sea')) return;
      if (!pen.ready('sea')) { ctx.after(pen.lost ? 1000 : 60, watch); return; }
      live = true;
      if (where) sea(clock.time);
      water.node.classList.add('on');
      ctx.after(FADE_MS, () => { if (!live) return; over = true; place(); });
    }

    /** 显卡把画布收走了：马上换回静态图，等它回来再接着画。 */
    function sink() {
      live = over = false;
      water.node.classList.remove('on');
      place();
      ctx.after(1000, watch);
    }

    const place = () => { lay(); stale = true; if (!clock.poke()) paint(0); };
    lay();
    clock.poke({ snap: true });
    ctx.after(CALM_MS, watch);
    watchScale(ctx, place);

    return {
      update(next, before) {
        view = next;
        if (!before || paceOnly(before, next)) return; // 头一次的内容挂上时已经画了
        if (next.now === 'done' && before.now !== 'done') { shone = true; ctx.after(DONE_MS, () => { shone = false; stale = true; clock.poke(); }); }
        place();
      },
      place,
      recolor() { colors = palette(ctx.sky); stale = true; if (where) { drawPole(); paint(0); } },
      sleep(value) { clock.sleep(value); },
      unmount() { pen.dispose(); for (const board of [air, water, pole]) board.drop(); },
    };
  },
};

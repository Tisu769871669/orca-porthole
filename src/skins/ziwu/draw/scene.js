// 板和尺。plate 是那块金属，只有反光在动（思考）、状态换的那一下才重画；ruler 是上沿一条尺，出字时一小段光沿着它走。停着时一张都不画。
// 思考时光斑每秒走 24 步，板上只重画它照着的上沿那一条；罗盘上的反光转过了看得出的一点点，才整块画。
import { CALM_MS, createBoard, watchScale } from '../../_kit/board.js';
import { createClock, paceOnly } from '../../_kit/clock.js';
import { mix } from '../../_kit/math.js';
import { moveSend } from '../../_kit/orca.js';
import { only } from '../../_kit/patch.js';
import { createPen } from '../../_kit/pen.js';
import { FACES } from '../lib/needle.js';
import { palette } from '../lib/palette.js';
import { PLATE, REST, plateColors, platePlace, stillPlate, tickStep } from '../lib/plate.js';

const OUT = 28;      // 板的画布比板四边多出这么多，留给影子和漏出去的光
const FADE_MS = 300;
const RULER = 20;    // 尺那一条多高
const TURN = 0.004;  // 反光转过这么多（弧度）才整块重画：离表心三百像素的地方也只差一个多像素

export default {
  slot: 'backdrop', // 纸从侧栏底下铺过去；板只在输入框那一块
  css: `
    .ground { position: absolute; inset: 0; background: var(--bg); }
    .seam { position: absolute; background: var(--rule); }
    .all { position: absolute; inset: 0; }
    .live { opacity: 0; }
    .live.on { opacity: 1; transition: opacity ${FADE_MS}ms linear; }
    .face { position: absolute; width: 58px; height: 58px; margin: -29px 0 0 -29px; opacity: 0; color: var(--lamp); stroke: var(--lamp); fill: none; transition: opacity var(--time-calm); }
    .face.on { opacity: 1; }
    .corners { position: absolute; opacity: 0; transition: opacity var(--time-calm); --c: var(--lamp);
      background: linear-gradient(var(--c), var(--c)) 0 0 / 14px 1.5px, linear-gradient(var(--c), var(--c)) 0 0 / 1.5px 14px, linear-gradient(var(--c), var(--c)) 100% 0 / 14px 1.5px, linear-gradient(var(--c), var(--c)) 100% 0 / 1.5px 14px,
        linear-gradient(var(--c), var(--c)) 0 100% / 14px 1.5px, linear-gradient(var(--c), var(--c)) 0 100% / 1.5px 14px, linear-gradient(var(--c), var(--c)) 100% 100% / 14px 1.5px, linear-gradient(var(--c), var(--c)) 100% 100% / 1.5px 14px;
      background-repeat: no-repeat; }
    .corners.on { opacity: 1; }
    /* 做完：一颗流星划进表盘 */
    .meteor { position: absolute; width: 170px; height: 2.4px; margin: -1.2px 0 0 -170px; transform-origin: 100% 50%; border-radius: 2px; background: linear-gradient(90deg, transparent, var(--lit)); opacity: 0; }
    .meteor::after { content: ''; position: absolute; right: -9px; top: -8px; width: 18px; height: 18px; border-radius: 50%; background: radial-gradient(circle, var(--lit), transparent 68%); opacity: 0.8; }
    .meteor.fly { animation: fly 1.25s cubic-bezier(0.35, 0, 0.25, 1) both; }
    @keyframes fly { 0% { opacity: 0; translate: var(--from); } 12% { opacity: 1; } 64% { opacity: 1; translate: 0 0; } 100% { opacity: 0; translate: 0 0; } }
  `,

  mount(ctx, first) {
    ctx.hide('window-back', 'chat-back', 'input-back', 'input-frame');
    const seams = ['left', 'top', 'foot'].map(() => ctx.el('div.seam'));
    const all = ctx.el('div.all');
    ctx.root.append(ctx.el('div.ground'), ...seams, all);
    const cold = createBoard(ctx, '2d', all);  // 静态的板，编译期间先用它
    const plate = createBoard(ctx, 'webgl', all);
    const ruler = createBoard(ctx, '2d', all);
    plate.node.classList.add('live');
    const meteor = ctx.el('div.meteor');
    const corners = ctx.el('div.corners');
    const face = ctx.el('div');
    face.innerHTML = `<svg class="face" viewBox="-29 -29 58 58">${FACES.lock}</svg>`;
    const lock = face.firstChild;
    all.append(meteor, corners, lock);
    const pen = createPen(ctx, { plate: PLATE }, plate.node, { onlost: sink });
    let view = first;
    let colors = palette(ctx.sky);
    let where = null;
    let run = 0.5;
    let live = false;
    let drawn = '';      // 板上现在画的是什么；空的就是要整块重画
    let angle = REST;    // 反光现在画在哪个角度
    let lamp = 0;        // 光斑上次画在哪

    const aims = () => ({
      think: Number(view.now === 'think'), write: Number(view.now === 'write'), wait: Number(view.now === 'wait'), fail: view.now === 'fail' ? (view.button === 'send' ? 0.15 : 1) : 0, // 有字要发了，红就退到只剩一丝
     
      ready: Number(view.button === 'send'), use: (view.level ?? 0) / 100,
    });
    const sweep = () => clock.time * 0.72 + 0.5;
    const rest = () => {
      if (!where || (view.now !== 'think' && view.now !== 'write')) return 0;
      return view.now === 'think' && Math.abs(Math.sin(sweep())) < 0.5 ? 12 : 24; // 光斑扫到两头时慢，12 步就够
    };
    const clock = createClock(ctx, { aims, rest, draw: paint, tau: { use: 0.4 }, busyFps: 24 });

    const shift = () => ({ ...where, x: where.x - plate.x, y: where.y - plate.y, dial: { ...where.dial, x: where.dial.x - plate.x, y: where.dial.y - plate.y } });

    function paint(dt) {
      if (!where) return;
      run = (run + dt * (view.flow ?? 0.5) * 0.52) % 1.12;
      const now = clock.now;
      // 光斑沿着尺子来回走，慢慢地
      const spot = mix(where.x + 70, where.ruler.to + 10, 0.5 + 0.5 * Math.cos(sweep()));
      const key = [now.think, now.wait, now.fail, now.ready].join();
      const aim = mix(REST, Math.PI - Math.atan2(where.y + 8 - where.dial.y, where.dial.x - spot), now.think);
      const full = key !== drawn || Math.abs(aim - angle) > TURN;
      if (!live) drawCold();
      else if (full || now.think) {
        if (full) { drawn = key; angle = aim; }
        const at = shift();
        const box = [Math.min(lamp, spot) - plate.x - 270, 0, at.dial.x + 2, at.y + 64]; // 光斑，连同罗盘射过来的那一束
        lamp = spot;
        pen.draw('plate', plate.width, plate.height, plate.scale, {
          B: [at.x, at.y, at.width, at.height], C: [at.dial.x, at.dial.y, at.dial.R, 5], M: [now.think, now.write, now.wait, 0],
          A: [angle, spot - plate.x, now.fail, Math.max(now.ready, now.wait)], ...plateColors(colors),
        }, { go: only(full ? null : [box], plate.scale) });
      }
      drawRuler(now, spot);
    }

    function drawCold() { stillPlate(cold.wipe(), shift(), colors, { fail: clock.now.fail }); }

    /** 一格 1%，亮到哪，上下文就用到哪，游标骑在那一格。读不到时只剩一把空尺。 */
    function drawRuler(now, spot) {
      const g = ruler.wipe();
      const { from, to } = where.ruler;
      const c = colors.g;
      const known = view.level !== null;
      const skip = tickStep(to - from);
      const thin = ruler.hair;
      const thick = Math.max(thin, Math.round(1.4 * ruler.scale) / ruler.scale);
      const bar = (x, w, h) => g.fillRect(ruler.snap(x - ruler.x) - (w > thin * 1.5 ? (w - thin) / 2 : 0), 1, w, h);
      for (let i = 0; i <= 100; i += skip) {
        const u = i / 100;
        const x = from + u * (to - from);
        const tall = i % 10 === 0 ? 10 : i % 5 === 0 ? 7 : 5;
        const used = known && u <= now.use + 0.001;
        g.fillStyle = i === 80 || (used && view.full) ? c.lamp : used ? c.hand : c.tick;
        g.globalAlpha = used ? 0.95 : i === 80 ? 0.8 : i % 10 === 0 ? 0.6 : i % 5 === 0 ? 0.42 : 0.26;
        bar(x, used || i === 80 ? thick : thin, tall);
        const beam = now.think * Math.exp(-(((x - spot) / 70) ** 2));
        if (beam > 0.03) { g.fillStyle = colors.dark ? '#ffffff' : c.hand; g.globalAlpha = beam * 0.9; bar(x, thin, tall + 2); }
        const lag = (run - u) * 100;
        const on = now.write * (lag >= 0 && lag < 8 ? 1 - lag / 8 : 0);
        if (on > 0.02) { g.fillStyle = c.lit; g.globalAlpha = on; bar(x, thick * 1.5, tall + 4); }
      }
      if (known) {
        const x = ruler.snap(from + now.use * (to - from) - ruler.x) + thin / 2;
        g.globalAlpha = 1;
        g.fillStyle = view.full ? c.lamp : c.hand;
        g.beginPath();
        g.moveTo(x, 11);
        g.lineTo(x - 3.6, 17.5);
        g.lineTo(x + 3.6, 17.5);
        g.fill();
      }
      g.globalAlpha = 1;
    }

    function lay() {
      const spot = ctx.place;
      const { chat, pane } = spot;
      where = spot.frame ? platePlace(spot) : null;
      all.hidden = !where;
      // 图纸上的几条细线：侧栏和正文之间、标签栏下面、最下面那条
      const line = 1 / cold.scale || 1;
      const lines = chat ? [
        { left: chat.left - 1, top: 0, width: line, height: pane.height }, { left: chat.left, top: chat.top - 1, width: chat.width, height: line }, { left: 0, top: chat.top + chat.height, width: pane.width, height: line },
      ] : [];
      seams.forEach((node, i) => { node.hidden = !lines[i]; for (const [name, value] of Object.entries(lines[i] ?? {})) node.style[name] = `${Math.round(value * (cold.scale || 1)) / (cold.scale || 1)}px`; });
      if (!where) return;
      const snapped = [cold, plate].map((board) => board.fit(where.x - OUT, where.y - OUT, where.width + OUT * 2, where.height + OUT * 2));
      if (snapped[1]) drawn = '';
      // 板的边对齐整像素，细线才不发虚
      for (const name of ['x', 'y']) where[name] = plate.snap(where[name]);
      for (const name of ['width', 'height']) where[name] = plate.snap(where[name]);
      ruler.fit(where.ruler.from - 6, where.y, where.ruler.to - where.ruler.from + 12, RULER);
      ruler.node.hidden = where.ruler.to - where.ruler.from < 60;
      Object.assign(lock.style, { left: `${where.dial.x}px`, top: `${where.dial.y}px` });
      lock.classList.toggle('on', where.asking);
      corners.classList.toggle('on', where.asking && view.now === 'wait');
      Object.assign(corners.style, { left: `${where.card.x}px`, top: `${where.card.y}px`, width: `${where.card.width}px`, height: `${where.card.height}px` });
      const [dx, dy] = [where.dial.x - where.dial.R - where.x + 30, 112];
      Object.assign(meteor.style, { left: `${where.dial.x - where.dial.R * 0.8}px`, top: `${where.dial.y - where.dial.R * 0.5}px`, rotate: `${Math.atan2(dy, dx)}rad` });
      meteor.style.setProperty('--from', `${-dx}px ${-dy}px`);
      moveSend(ctx, where.aim.x, where.aim.y, where.inset);
      ctx.headroom(spot.frame.top - where.y + 22);
    }

    function redraw() { drawn = ''; paint(0); }

    function watch() {
      if (live || pen.failed('plate')) return;
      if (!pen.ready('plate')) { ctx.after(pen.lost ? 1000 : 60, watch); return; }
      live = true;
      redraw();
      if (clock.moving) clock.poke();
      plate.node.classList.add('on');
      ctx.after(FADE_MS + 60, () => { cold.node.style.display = live ? 'none' : ''; }); // 换上来以后底下那张就用不着了，留着也要跟着合成
    }

    /** 显卡把画布收走了：换回静态的板，等它回来。 */
    function sink() {
      live = false;
      plate.node.classList.remove('on');
      cold.node.style.display = '';
      redraw();
      ctx.after(1000, watch);
    }

    const place = () => { lay(); if (!clock.poke()) redraw(); };
    lay();
    clock.poke({ snap: true });
    ctx.after(CALM_MS, watch);
    watchScale(ctx, place);

    return {
      update(next, before) {
        view = next;
        if (!before || paceOnly(before, next)) return; // 头一次的内容挂上时已经画了
        lay();
        if (next.now === 'done' && before.now !== 'done' && ctx.motion !== 'still') { meteor.classList.remove('fly'); void meteor.offsetWidth; meteor.classList.add('fly'); }
        if (!clock.poke()) redraw();
      },
      place,
      recolor() { colors = palette(ctx.sky); redraw(); },
      sleep(value) { drawn = ''; clock.sleep(value); },
      unmount() { pen.dispose(); for (const board of [cold, plate, ruler]) board.drop(); },
    };
  },
};

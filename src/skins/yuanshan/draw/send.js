// 发送键：一方朱砂印。能发送是实的“行”，不能发送只有轮廓；忙的时候是“止”，做完那几秒盖一个“成”，出错以后是空心的“误”。
import { stayed } from '../../_kit/orca.js';
import { sealSvg } from '../lib/seal.js';

const FACES = { on: ['go', true], off: ['go', false], stop: ['stop', true], done: ['done', true, true], lost: ['wrong', false] };

export default {
  slot: 'send',
  css: `
    .seal { position: absolute; left: 50%; top: 50%; width: 46px; height: 46px; margin: -23px 0 0 -23px; opacity: 0; scale: 1.12; transition: opacity var(--time-quick) linear, scale var(--time-quick) var(--ease); }
    .seal svg { display: block; }
    [data-face=on] .on, [data-face=stop] .stop { opacity: 1; scale: 1; }
    [data-face=off] .off { opacity: 0.5; scale: 1; }
    [data-face=lost] .lost { opacity: 0.95; scale: 1; }
    [data-face=done] .done { opacity: 1; scale: 1; animation: press 0.36s cubic-bezier(0.2, 0.9, 0.3, 1); }
    @keyframes press { from { opacity: 0; transform: scale(1.5) rotate(-9deg); } }
    .small { position: absolute; inset: 0; scale: 0.76; }
  `,
  mount(ctx) {
    ctx.hide('send-face');
    const box = ctx.el('div');
    const fit = () => box.classList.toggle('small', Boolean(stayed(ctx.place))); // 挪不成时盖小一号的，不压着麦克风
    box.append(...Object.entries(FACES).map(([name, [glyph, solid, round]]) => { const node = ctx.el(`div.seal.${name}`); node.innerHTML = sealSvg(glyph, { solid, round }); return node; }));
    ctx.root.append(box);
    return { place: fit, update({ button, now }) { fit(); box.dataset.face = button === 'stop' ? 'stop' : button === 'send' ? 'on' : now === 'fail' ? 'lost' : now === 'done' ? 'done' : 'off'; } };
  },
};

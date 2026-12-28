// 发送键：罗盘针。能发送时转到正北，亮起来；不能发时歪着、暗着。忙的时候是停止键。出错以后针掉头朝南，等你再说一句。
import { stayed } from '../../_kit/orca.js';
import { FACES } from '../lib/needle.js';

export default {
  slot: 'send',
  css: `
    svg { position: absolute; left: 50%; top: 50%; width: 58px; height: 58px; margin: -29px 0 0 -29px; overflow: visible; fill: none; stroke: var(--tick); color: var(--hand); }
    .compass, .stop { transition: opacity var(--time-quick) linear; }
    .stop { opacity: 0; stroke: var(--hand); }
    .needle { transform: rotate(-38deg); transition: transform 0.55s cubic-bezier(0.3, 1.7, 0.5, 1); }
    .north { fill: var(--tick); transition: fill var(--time-calm); }
    .gleam { opacity: 0.15; } .south { fill: var(--brass); opacity: 0.45; } .pin { fill: var(--bg); }
    .compass { opacity: 0.75; }
    [data-face=on] .compass { opacity: 1; }
    [data-face=on] .needle { transform: none; }
    [data-face=on] .north { fill: var(--lit); } [data-face=on] .gleam { opacity: 0.6; } [data-face=on] .south { opacity: 0.75; }
    [data-face=stop] .compass { opacity: 0; } [data-face=stop] .stop { opacity: 1; }
    [data-face=lost] .compass { opacity: 1; stroke: color-mix(in srgb, var(--fail) 60%, var(--tick)); } [data-face=lost] .needle { transform: rotate(-172deg); } [data-face=lost] .north { fill: var(--fail); }
    .still * { transition: none !important; }
    .small svg { width: 34px; height: 34px; margin: -17px 0 0 -17px; }
  `,
  mount(ctx) {
    ctx.hide('send-face');
    const box = ctx.el('div');
    box.innerHTML = `<svg viewBox="-29 -29 58 58" aria-hidden="true"><g class="compass">${FACES.card}${FACES.needle}</g><g class="stop">${FACES.stop}</g></svg>`;
    ctx.root.append(box);
    const fit = () => box.classList.toggle('small', Boolean(stayed(ctx.place))); // 挪不成时跟着小罗盘缩一号
    return {
      place: fit,
      update({ button, now }) {
        fit();
        box.classList.toggle('still', ctx.motion === 'still');
        box.dataset.face = button === 'stop' ? 'stop' : button === 'send' ? 'on' : now === 'fail' ? 'lost' : 'off';
      },
    };
  },
};

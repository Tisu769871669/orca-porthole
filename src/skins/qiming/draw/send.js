// 发送键：海平线上的那颗星。不能发是灰的，能发就亮；它在忙时是一圈水手的停止键。出错后没字可发时，星只剩一圈珊瑚色的边。
import { STAR_PATH } from '../lib/star.js';

export default {
  slot: 'send',
  css: `
    svg { position: absolute; left: 50%; top: 50%; width: 56px; height: 56px; margin: -28px 0 0 -28px; overflow: visible; }
    g { opacity: 0; transition: opacity var(--time-quick) linear; }
    [data-face=on] .on, [data-face=off] .off, [data-face=stop] .stop, [data-face=lost] .lost { opacity: 1; }
    .halo stop { stop-color: var(--star); }
    .body stop:nth-child(n+3) { stop-color: var(--star); }
    .off path { fill: var(--faint); }
    .stop circle { fill: var(--bg); fill-opacity: 0.72; stroke: var(--ring); stroke-width: 1.2; }
    .stop rect { fill: var(--strong); }
    .lost path { fill: var(--bg); fill-opacity: 0.55; stroke: var(--fail); stroke-width: 1.5; stroke-linejoin: round; }
  `,
  mount(ctx) {
    ctx.hide('send-face');
    const box = ctx.el('div');
    // 深色里星芯是白的、星芒透一点；浅色里要压得住底，芒更实。
    const paint = () => {
      const dark = ctx.sky.scheme === 'dark';
      box.style.setProperty('--ring', dark ? 'var(--rim)' : 'var(--accent)');
      box.innerHTML = `<svg viewBox="-28 -28 56 56" aria-hidden="true"><defs>
        <radialGradient id="body" class="body"><stop offset="0" stop-color="#fff"/><stop offset=".22" stop-color="${dark ? '#fff' : '#fff3d4'}"/><stop offset=".55"/><stop offset="1" stop-opacity="${dark ? 0.55 : 0.9}"/></radialGradient>
        <radialGradient id="halo" class="halo"><stop offset="0" stop-opacity="${dark ? 0.75 : 0.5}"/><stop offset=".3" stop-opacity=".22"/><stop offset="1" stop-opacity="0"/></radialGradient></defs>
        <g class="off"><path d="${STAR_PATH.solid}"/><circle r="1.6" fill="#fff" opacity=".5"/></g>
        <g class="on"><circle r="26" fill="url(#halo)"/><path d="${STAR_PATH.solid}" fill="url(#body)"/><circle r="3.4" fill="#fff"/></g>
        <g class="stop"><circle r="17"/><rect x="-5" y="-5" width="10" height="10" rx="2"/></g>
        <g class="lost"><path d="${STAR_PATH.hollow}"/></g></svg>`;
    };
    paint();
    ctx.root.append(box);
    return {
      update({ button, now }) { box.dataset.face = button === 'stop' ? 'stop' : button === 'send' ? 'on' : now === 'fail' ? 'lost' : 'off'; },
      recolor: paint,
    };
  },
};

// 罗盘面上的几样东西，60×60，圆心是原点。needle 的角度由外面用 CSS 转。
export const FACES = {
  card: '<path d="M0-28.5v4M0 24.5v4M-28.5 0h4M24.5 0h4" stroke-width="1.3" opacity=".7"/>',
  needle: '<g class="needle" stroke="none"><path class="north" d="M0-22.5L5.500 0h-11z"/><path class="gleam" d="M0-22.500L0 0h-5.500z" fill="#fff"/><path class="south" d="M0 22.500L5.500 0h-11z"/><circle class="pin" r="2"/></g>',
  stop: '<circle r="13.5" stroke-width="1.3"/><rect x="-4.5" y="-4.5" width="9" height="9" rx="1" stroke="none" fill="currentColor"/>',
  lock: '<path d="M-13-6v-7h7M13-6v-7h-7M-13 6v7h7M13 6v7h-7" stroke-width="1.6"/><circle r="2.4" stroke="none" fill="currentColor"/>',
};

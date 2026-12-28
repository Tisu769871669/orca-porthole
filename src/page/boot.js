// 注入的入口。同一段脚本在每个新文档一打开就跑，所以先看清楚自己在哪。
import { PAGE_KEY } from '../identity.mjs';
import { createSuite } from './suite.js';

const KEY = Symbol.for(PAGE_KEY);

export default function boot(build) {
  if (window !== window.top) return; // 插件面板、预览这些嵌在里面的页面不进
  if (location.protocol !== 'file:' || !/\/out\/renderer\/(?:index|space|popout)\.html$/.test(location.pathname)) return;
  const old = window[KEY];
  if (old?.build === build) return;
  old?.destroy();
  const suite = createSuite(window, build);
  Object.defineProperty(window, KEY, { value: { ...suite, destroy() { suite.destroy(); delete window[KEY]; } }, configurable: true, enumerable: false });
}

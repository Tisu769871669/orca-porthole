// 换皮肤时，新的一套从发送键漫开。用浏览器自带的 View Transitions：先拍下旧样子盖在上面，换完再从发送键开始把它一圈圈擦掉。
// 底下一直是活的新页面，所以漫开时照样能点、能滚、能打字，也没有空白的一瞬。
import { CSS_PREFIX } from '../identity.mjs';

export const SPREAD_MS = 680;
const EDGE = 180;     // 漫开的边有多软
const LATE_MS = 1000; // 浏览器这么久还没拍好旧样子（窗口被完全挡住时会停画），就不等了
const MOUSE = ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click'];
const FOCUSABLE = 'button, a[href], input, textarea, select, [tabindex], [contenteditable="true"]';

export function createSpread({ win, origin, calm, onSight = () => {} }) {
  const doc = win.document;
  const sheet = new win.CSSStyleSheet();
  const off = new win.AbortController();
  // 挂在 window 上，要赶在面板“点到外面就关”之前；所以 suite.js 里它也得比面板先建。
  const listen = (type, fn) => win.addEventListener(type, fn, { capture: true, signal: off.signal });
  let composing = false;
  let moving = null;
  let blind = false; // 正在拍照：浏览器这几十毫秒里说不出鼠标点到谁，一律算在 <html> 头上
  // 正在用输入法选字时不漫开：没上屏的字还没定，画面一换，选字框可能跟丢。
  listen('compositionstart', () => { composing = true; });
  listen('compositionend', () => { composing = false; });
  // 选到一半点去别处，有时等不到 compositionend。
  listen('focusout', () => { composing = false; });

  // 拍照时点的几下先收着，拍完照原样补给真正点中的那个，一下都不丢。
  let missed = [];
  let astray = false; // 按下的那一刻正在拍照，松手时已经拍完：这一下 click 还是会算到 <html> 头上
  for (const type of MOUSE) {
    listen(type, (event) => {
      if (!event.isTrusted) return;
      const lost = event.target === doc.documentElement;
      if (type === 'pointerdown') astray = lost && blind;
      if (!lost || !(blind || (astray && type === 'click'))) return;
      if (type === 'click') astray = false;
      event.preventDefault(); // 不然输入框会以为人点了空白处，丢掉焦点
      event.stopImmediatePropagation();
      missed.push(event);
      if (!blind) resend();
    });
  }

  /** 这一点上最里面的那个元素，我们自己的 Shadow DOM 也钻进去。 */
  function under({ clientX, clientY }) {
    let node = null;
    for (let scope = doc; scope; scope = node.shadowRoot) {
      const hit = scope.elementFromPoint(clientX, clientY);
      if (!hit || hit === node) break;
      node = hit;
    }
    return node;
  }

  function resend() {
    const events = missed;
    missed = [];
    for (const event of events) {
      const node = under(event);
      const kept = node?.dispatchEvent(new event.constructor(event.type, event));
      if (kept && event.type === 'mousedown') node.closest(FOCUSABLE)?.focus({ preventScroll: true });
    }
  }

  function see() {
    if (!blind) return;
    blind = false;
    resend();
    onSight();
  }

  /** wiping 为假时整页都要拍进去；换完以后 <html> 不再进快照，新页面就是活的，鼠标才点得着。 */
  function draw({ x, y }, wiping) {
    const far = Math.ceil(Math.hypot(Math.max(x, win.innerWidth - x), Math.max(y, win.innerHeight - y)));
    const ring = `${CSS_PREFIX}ring`;
    const name = `${CSS_PREFIX.slice(2)}spread`;
    sheet.replaceSync(`@property ${ring} { syntax: "<length>"; inherits: true; initial-value: 0px; }
      @keyframes ${name} { from { ${ring}: ${-EDGE}px; } to { ${ring}: ${far}px; } }
      ${wiping ? ':root { view-transition-name: none !important; }' : ''}
      ::view-transition { pointer-events: none; }
      ::view-transition-group(root) { animation: none; }
      ::view-transition-old(root) { mix-blend-mode: normal; animation: ${name} ${SPREAD_MS}ms cubic-bezier(0.45, 0.05, 0.35, 1) both;
        mask: radial-gradient(circle at ${x}px ${y}px, transparent var(${ring}), #000 calc(var(${ring}) + ${EDGE}px)); }`);
  }

  return {
    sheet,
    get moving() { return Boolean(moving); },
    get blind() { return blind; },
    /** change 里把该换的一口气换完。看不见、静止、正在选字、浏览器不支持时直接换。@returns change 的结果 */
    run(change) {
      if (!doc.startViewTransition || doc.hidden || composing || calm()) {
        moving?.skipTransition(); // 上一次还没漫完，别让它的旧样子留在上面
        return change();
      }
      const from = origin();
      draw(from, false);
      return new Promise((resolve, reject) => {
        let done = false;
        const once = () => {
          if (done) return;
          done = true;
          win.clearTimeout(late);
          try { resolve(change()); } catch (error) { reject(error); }
          if (moving === move) draw(from, true);
        };
        blind = true;
        const move = doc.startViewTransition(once);
        const late = win.setTimeout(() => { once(); move.skipTransition(); }, LATE_MS);
        moving = move;
        const mine = (fn) => () => { if (moving === move) fn(); };
        move.ready.then(mine(see), () => {}); // 又换了一套时，前一次会被跳过，不算错
        move.finished.catch(() => {}).then(mine(() => {
          moving = null;
          sheet.replaceSync('');
          see();
        }));
      });
    },
    destroy() {
      moving?.skipTransition();
      moving = null;
      blind = false;
      resend();
      off.abort();
      sheet.replaceSync('');
    },
  };
}

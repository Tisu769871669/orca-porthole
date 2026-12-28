// 换皮肤时让 Orca 自己的颜色和我们的一起变。
//
// Orca 换主题要绕一大圈：后台 → 插件 → 主进程 → 界面重画，零点几秒后才落到页面上，比皮肤晚。
// 落地时它把颜色变量写在 <html> 的 style 上：先零星写一两笔，过一会儿一口气写完整批，同时落一个记号。所以：
//   1. 换之前先 hold()，记下现在的颜色
//   2. Orca 每写一笔，赶在画到屏幕上之前（MutationObserver 比画早），用我们自己的样式把变了的那几项按旧值钉住
//   3. 皮肤换上的同一口气里 drop()，拔掉钉子，新颜色跟着一起露出来
// Orca 写的东西一个字都不改，所以不管中间出什么岔子，拔掉钉子就是它自己的样子。
// 等太久就不等了，颜色随它自己什么时候到。
const MARK = 'data-plugin-app-theme'; // 整批写完的记号，值不变也会重写一遍
const LONGEST_MS = 1500;    // 从 hold 算起最多等这么久
const LANDING_MS = 400;     // 后台说换好了，页面上却还没见到，再等这么久

export function createCurtain({ win }) {
  const root = win.document.documentElement;
  const sheet = new win.CSSStyleSheet();
  let held = null; // { old, pins: Map, ready, open, timers }

  const colors = () => new Map([...root.style].filter((name) => name.startsWith('--')).map((name) => [name, root.style.getPropertyValue(name).trim()]));

  /** 原来没写在 style 上的，旧值在 Orca 自己的样式里：把新写的先拿开，看一眼，再原样放回。同一口气做完，画不出来。 */
  function builtin(names) {
    const text = root.getAttribute('style');
    names.forEach((name) => root.style.removeProperty(name));
    const seen = win.getComputedStyle(root);
    const values = names.map((name) => [name, seen.getPropertyValue(name).trim()]);
    root.setAttribute('style', text ?? '');
    return values;
  }

  function pin() {
    const now = colors();
    const fresh = [...new Set([...now.keys(), ...held.old.keys()])].filter((name) => !held.pins.has(name) && now.get(name) !== held.old.get(name));
    if (!fresh.length) return;
    for (const [name, value] of builtin(fresh.filter((item) => !held.old.has(item)))) held.pins.set(name, value);
    for (const name of fresh) if (held.old.has(name)) held.pins.set(name, held.old.get(name));
    // 原来根本没有的变量，写 initial 就等于没有。
    sheet.replaceSync(`:root { ${[...held.pins].map(([name, value]) => `${name}: ${value || 'initial'} !important;`).join(' ')} }`);
  }

  const watch = new win.MutationObserver((records) => {
    if (!held) return;
    pin();
    watch.takeRecords(); // 刚才拿开又放回的那几下是我们自己的
    if (records.some((record) => record.attributeName === MARK)) held.open();
  });

  function hold() {
    if (held) return;
    let open;
    const ready = new Promise((resolve) => { open = resolve; });
    // 后台半路没了也不能一直钉着，最后一个定时器兜底。
    held = { old: colors(), pins: new Map(), ready, open, timers: [win.setTimeout(() => open(), LONGEST_MS), win.setTimeout(drop, LONGEST_MS * 3)] };
    watch.observe(root, { attributes: true, attributeFilter: ['style', MARK] });
  }

  function drop() {
    if (!held) return;
    watch.disconnect();
    held.timers.forEach((timer) => win.clearTimeout(timer));
    const { pins, open } = held;
    held = null;
    if (pins.size) {
      sheet.replaceSync('');
      root.setAttribute('style', root.getAttribute('style') ?? ''); // 原样写一遍：Orca 里照着颜色变动做事的，重新看一眼
    }
    open();
  }

  return {
    sheet, hold, drop,
    /** 后台说完了：没换（changed 为 false）就不用等；换了就等它落到页面上。 */
    settled(changed) {
      if (!held) return;
      if (!changed) held.open();
      else held.timers.push(win.setTimeout(held.open, LANDING_MS));
    },
    /** 没在等颜色时是 null。 */
    ready: () => held?.ready ?? null,
  };
}

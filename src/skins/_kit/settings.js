// 顶栏的入口和设置面板。皮肤是三扇圆窗，天色是四枚小圆，其余五项一行一项。三套排法一样，窗框、开关、字体各写各的。
import { useFonts } from './fonts.js';
import { PANEL_CSS, createDoor } from './panel.js';

const CSS = `
  .entry { all: unset; position: absolute; display: flex; align-items: center; justify-content: center; gap: 7px; pointer-events: auto; cursor: pointer; color: var(--ink); font-size: 13px; border-radius: var(--round-2); white-space: nowrap; overflow: hidden; transition: background var(--time-quick); }
  .entry:hover, .entry[aria-expanded=true] { background: var(--hover); }
  .entry:focus-visible { outline: 1.5px solid var(--accent); outline-offset: -2px; }
  .entry svg { width: 18px; height: 18px; flex: none; }
  .pop { width: min(392px, calc(100vw - 16px)); padding: 16px 20px 12px; }
  header { display: flex; align-items: center; gap: 8px; margin-bottom: 8px; }
  header > svg { width: 22px; height: 22px; }
  h2 { margin: 0; font: 600 16px/1.3 var(--font-label); font-weight: var(--label-weight, 600); }
  header small { color: var(--ink-2); font-family: var(--font-number); font-size: 14px; flex: 1; }
  .rows[inert] { opacity: 0.4; }
  .row { display: flex; align-items: center; justify-content: space-between; gap: 12px; min-height: 44px; border-top: 1px solid var(--rule); }
  .row > label { font-size: 13.5px; font-family: var(--font-label); }
  .row small { display: block; font-size: 12px; color: var(--ink-2); margin-top: -2px; }
  .row.looks { display: block; padding: 10px 0 8px; }
  .ports { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 12px 6px; padding: 6px 6px 0; }
  .ports button, .skies button { display: grid; justify-items: center; color: var(--ink-2); line-height: 1; position: relative; }
  /* 圆窗：一圈金属窗框，四颗铆钉。选中的那扇亮起来 */
  .ports i { display: block; position: relative; padding: 8px; border-radius: 50%; background: radial-gradient(circle, transparent 41px, var(--frame-2) 42px, var(--frame-1) 46px, var(--frame-3) 50px); box-shadow: 0 0 0 1px var(--frame-3), 0 6px 16px -8px rgb(0 0 0 / 0.6); }
  .ports u { display: block; width: 84px; height: 84px; border-radius: 50%; box-shadow: 0 0 0 1px var(--frame-3); background: linear-gradient(var(--raised), var(--line)) center / cover; }
  .ports i::before { content: ''; position: absolute; inset: 3px; border-radius: 50%; background: radial-gradient(circle at 50% 2px, var(--frame-3) 1.2px, transparent 1.8px), radial-gradient(circle at 50% calc(100% - 2px), var(--frame-3) 1.2px, transparent 1.8px), radial-gradient(circle at 2px 50%, var(--frame-3) 1.2px, transparent 1.8px), radial-gradient(circle at calc(100% - 2px) 50%, var(--frame-3) 1.2px, transparent 1.8px); }
  .ports i::after { content: ''; position: absolute; inset: 8px; border-radius: 50%; background: linear-gradient(140deg, rgb(255 255 255 / 0.2), transparent 34%); box-shadow: inset 0 2px 6px rgb(0 0 0 / 0.35); }
  .ports span { margin-top: 9px; font-size: 14px; line-height: 1.2; font-family: var(--font-label); }
  .ports [aria-pressed=true] span, .skies [aria-pressed=true] { color: var(--strong); }
  .ports [aria-pressed=true] i { --frame-1: #f3dca6; --frame-2: #c79b4e; --frame-3: #8a6528; box-shadow: 0 0 0 1px var(--frame-3), 0 0 22px -2px rgb(240 190 100 / 0.55); }
  .ports button:hover:not([aria-pressed=true]) i { --frame-1: #9aa3b3; }
  .ports .bad u { filter: grayscale(1); opacity: 0.4; }
  .skies { display: flex; justify-content: space-between; margin: 16px 0 4px; padding: 0 6px; }
  .skies button { grid-template-columns: auto auto; align-items: center; gap: 8px; font-size: 13px; height: 36px; font-family: var(--font-label); }
  .skies u { display: block; width: 30px; height: 30px; border-radius: 50%; box-shadow: 0 0 0 1px var(--line); background: var(--raised); }
  .skies u { position: relative; overflow: hidden; } .skies s { position: absolute; inset: 0; clip-path: polygon(100% 22%, 100% 100%, 22% 100%); }
  .skies [aria-pressed=true] u { box-shadow: 0 0 0 2px var(--surface), 0 0 0 3.5px var(--chosen, var(--accent)); }
  .seg { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 4px; }
  .row.looks .seg { justify-content: flex-start; }
  .seg button { height: 30px; line-height: 30px; padding: 0 10px; border-radius: var(--round-2); color: var(--ink-2); font-size: 13px; font-family: var(--font-label); position: relative; white-space: nowrap; }
  .seg button:hover { color: var(--ink); }
  .seg button[aria-pressed=true] { color: var(--strong); background: var(--sel); }
  .seg.many button { padding: 0 8px; }
  .seg.many button[aria-pressed=true] span::before { content: ''; display: inline-block; width: 8px; height: 4px; margin-right: 6px; border: solid currentColor; border-width: 0 0 1.5px 1.5px; transform: translateY(-3.5px) rotate(-45deg); }
  .flip { position: relative; width: 40px; height: 24px; flex: none; }
  .flip i { position: absolute; inset: 2px; border-radius: 12px; background: var(--field); box-shadow: inset 0 0 0 1px var(--rule); font-style: normal; }
  .flip i::after { content: ''; position: absolute; left: 3px; top: 3px; width: 14px; height: 14px; border-radius: 50%; background: var(--ink-2); transition: transform 0.18s, background 0.18s; }
  .flip[aria-pressed=true] i { background: color-mix(in srgb, var(--accent) 34%, transparent); }
  .flip[aria-pressed=true] i::after { transform: translateX(16px); background: var(--strong); }
  .aimed [data-aim] { outline: 1.5px solid var(--accent); outline-offset: 2px; border-radius: 6px; }
  p { margin: 6px 0; font-size: 12px; line-height: 1.5; color: var(--fail); }
`;

const PORTS = ['qiming', 'ziwu', 'yuanshan']; // ports.webp 里从左到右的三扇，上排深色、下排浅色
const SKIES = ['dawn', 'day', 'dusk', 'night']; // skies.webp 里从左到右的四枚

/** 顶栏和面板标题上的标志：一扇圆圆窗，窗里是当前皮肤的缩影。inside 用 20×20 的画布画。 */
const badge = (inside) => `<svg viewBox="0 0 20 20" aria-hidden="true"><defs><clipPath id="hole"><circle cx="10" cy="10" r="7.6"/></clipPath></defs><g clip-path="url(#hole)">${inside}</g><circle cx="10" cy="10" r="8.4" fill="none" stroke="currentColor" stroke-width="1.6"/></svg>`;

/**
 * @param inside 圆窗里那幅小画，SVG 片段，颜色用变量
 * @param flip   开关的样子：(ctx, 开着没有, words) => 元素数组；不给就是一枚滑块
 */
export function settings({ inside, fonts = [], css = '', flip = null }) {
  return {
    slot: 'window',
    css: PANEL_CSS + CSS + css,
    mount(ctx) {
      const label = ctx.el('span');
      const entry = ctx.el('button.entry', { type: 'button', 'aria-haspopup': 'dialog' });
      entry.innerHTML = badge(inside);
      entry.append(label);
      const box = ctx.el('section.pop', { role: 'dialog' });
      ctx.root.append(entry, box);
      const free = useFonts(ctx, fonts);
      const door = createDoor(ctx, box, null);
      let view = null;
      let clicked = null; // 鼠标点的那一项不用再圈出来，键盘停着的才圈
      ctx.on(entry, 'click', () => ctx.do.toggle());
      ctx.on(box, 'click', (event) => { const id = event.target.closest('[data-pick]')?.dataset.pick; if (id) { clicked = id; ctx.do.pick(id); } });

      const sprite = (file, columns, column, row) => { try { return `url("${ctx.url(file)}") ${columns > 1 ? (column / (columns - 1)) * 100 : 0}% ${row * 100}% / ${columns * 100}% 200%`; } catch { return ''; } };
      const pick = (id, on, ...inner) => ctx.el('button', { type: 'button', 'data-pick': id, 'aria-pressed': String(on), 'data-aim': id === view.aim }, ...inner);
      const word = (id, text, on) => pick(id, on, ctx.el('span', { text }));
      const choices = (item, group, many) => ctx.el(`div.seg${many ? '.many' : ''}`, { role: 'group', 'aria-label': group.name }, ...group.options.map((one) => word(`${item}:${one.value}`, one.label, one.on)));
      const row = (name, control, hint) => ctx.el('div.row', {}, ctx.el('label', { text: name }, hint && ctx.el('small', { text: hint })), control);
      function turn(id, name, on) {
        const node = pick(id, on, ...(flip ? flip(ctx, on, view.words) : [ctx.el('i')]));
        node.className = 'flip';
        node.setAttribute('aria-label', `${name}${ctx.t('，', ', ')}${on ? view.words.on : view.words.off}`);
        return node;
      }

      function fill() {
        const { words } = view;
        const dark = ctx.sky.scheme === 'dark' ? 0 : 1;
        const head = ctx.el('header');
        head.innerHTML = badge(inside);
        head.append(ctx.el('h2', { text: view.title }), ctx.el('small', { text: view.subtitle }), turn('on', view.title, view.on));
        const port = (item) => {
          const glass = ctx.el('u');
          const at = PORTS.indexOf(item.id);
          if (at >= 0) glass.style.background = sprite('ports.webp', PORTS.length, at, dark);
          const node = pick(`skin:${item.id}`, item.on, ctx.el('i', {}, glass), ctx.el('span', { text: item.name }));
          node.classList.toggle('bad', Boolean(item.error));
          return node;
        };
        const disc = (item) => {
          const glass = ctx.el('u');
          // 每种天色深浅都有一版：现在这种深浅的占大半，另一种露一角，一眼认得出是哪种天
          const other = ctx.el('s');
          glass.style.background = sprite('skies.webp', SKIES.length, SKIES.indexOf(item.id), dark);
          other.style.background = sprite('skies.webp', SKIES.length, SKIES.indexOf(item.id), 1 - dark);
          glass.append(other);
          return pick(`sky:${item.id}`, item.on, glass, ctx.el('span', { text: item.name }));
        };
        const rows = ctx.el('div.rows', { inert: !view.on },
          ctx.el('div.row.looks', {},
            ctx.el('div.ports', { role: 'group', 'aria-label': words.skin }, ...view.skins.map(port)),
            ...view.skins.filter((item) => item.error).map((item) => ctx.el('p', { text: `${item.name}${ctx.t('：', ': ')}${item.error}` })),
            ctx.el('div.skies', { role: 'group', 'aria-label': view.follow.name }, ...view.skies.map(disc)),
            choices('follow', view.follow)),
          row(view.motion.name, choices('motion', view.motion)),
          row(view.buddies.name, turn('buddies', view.buddies.name, view.buddies.value), view.buddies.hint),
          row(view.show.name, choices('show', view.show, true)),
          row(view.picker.name, choices('picker', view.picker)),
          row(view.language.name, choices('language', view.language)));
        const top = box.scrollTop;
        box.replaceChildren(head, rows, ...(view.saved ? [ctx.el('p', { text: view.saved, role: 'alert' })] : []));
        box.scrollTop = top;
        box.classList.toggle('aimed', view.aim !== clicked);
      }

      function lay() {
        const { entry: spot, pane } = ctx.place;
        entry.hidden = !spot;
        if (!spot) return;
        Object.assign(entry.style, { left: `${spot.left}px`, top: `${spot.top + 4}px`, width: `${spot.width}px`, height: `${spot.height - 8}px` });
        label.hidden = spot.width < 60;
        const width = Math.min(392, pane.width - 16);
        const down = spot.edge === 'top';
        Object.assign(box.style, {
          left: `${Math.max(8, Math.min(spot.left + spot.width - width + 14, pane.width - width - 14))}px`,
          top: down ? `${spot.top + spot.height + 6}px` : 'auto', bottom: down ? 'auto' : `${pane.height - spot.top + 6}px`, maxHeight: `${pane.height - spot.height - 24}px`,
        });
      }

      return {
        update(next) {
          if (!next.open) clicked = null;
          view = next;
          label.textContent = view.title;
          entry.title = view.open ? view.words.close : view.words.open;
          entry.setAttribute('aria-expanded', String(view.open));
          box.setAttribute('aria-label', view.title);
          if (view.open) fill();
          lay();
          door.set(view.open);
        },
        place: lay,
        recolor() { if (view?.open) fill(); },
        unmount: free,
      };
    },
  };
}

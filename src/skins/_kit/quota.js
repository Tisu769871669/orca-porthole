// 额度面板的骨架：哪家的、两个大数字、几时重置、几点测的、这个对话的用量。中间那只表盘每套自己画。
import { useFonts } from './fonts.js';
import { badge, faceOf } from './marks.js';
import { morph } from './morph.js';
import { PANEL_CSS, createDoor, createView, layPanel } from './panel.js';
import { watchScale } from './board.js';

const CSS = `
  .pop { padding: 16px 22px; }
  /* 左边写现在是哪家，右边一排图标：位置是定的，翻页时谁也不挤谁。图标多到放不下才整排换到下一行，跟名字左边对齐。 */
  .head { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 20px; margin: 0 -8px 6px 0; }
  .who { flex: 1 1 104px; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-family: var(--font-label); font-size: 15px; font-weight: 500; line-height: 28px; color: var(--strong); }
  .tabs { display: flex; flex-wrap: wrap; gap: 2px; margin-left: -8px; }
  .tabs button { box-sizing: border-box; min-width: 32px; height: 28px; padding: 0 8px; color: var(--ink-2); border-radius: var(--round-2); display: flex; align-items: center; justify-content: center; gap: 5px; font-size: 12.5px; transition: background var(--time-quick), color var(--time-quick); }
  .tabs button > * { pointer-events: none; }
  .tabs button:hover { color: var(--ink); background: var(--hover); }
  .tabs button[aria-selected=true] { color: var(--strong); background: var(--sel); }
  .mark { width: 16px; height: 16px; } .mark svg { display: block; }
  .initial { font-family: var(--font-label); font-size: 13px; font-weight: 600; font-style: normal; line-height: 16px; text-align: center; }
  .main { display: flex; align-items: center; gap: 22px; min-height: 200px; }
  .dial { position: relative; width: 200px; height: 200px; flex: none; margin-left: -6px; }
  .nums { min-width: 0; flex: 1; } .nums > :first-child { margin-top: 0; } .nums > :last-child { margin-bottom: 0; }
  .num { display: grid; grid-template-columns: auto 1fr; column-gap: 10px; align-items: baseline; margin: 12px 0; }
  .num b { font: var(--figure-large) var(--font-number); color: var(--strong); font-variant-numeric: lining-nums tabular-nums; }
  .num b.words { font-size: 30px; grid-column: 1 / 3; }
  .num em { font-style: normal; font-size: 0.42em; color: var(--ink-2); margin-left: 2px; }
  .num span { font-size: 14px; font-family: var(--font-label); }
  .num small { grid-column: 1 / 3; font-size: 12.5px; color: var(--ink-2); }
  .num.low b, .num.low em { color: var(--hot); }
  .more { display: flex; justify-content: space-between; gap: 10px; font-size: 12.5px; color: var(--ink-2); }
  .pool { font-size: 12.5px; line-height: 18px; color: var(--ink-2); } .pool p { margin: 0; } .pool div { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 0 8px; } .pool b { margin-left: 4px; }
  .more b, .pool b { font-weight: 400; color: var(--ink); } .low > b { color: var(--hot); }
  .facts { display: grid; grid-template-columns: repeat(3, auto); justify-content: space-between; gap: 4px 14px; margin: 10px 0 0; padding-top: 12px; border-top: 1px solid var(--rule); }
  dt { font-size: 12px; color: var(--ink-2); font-family: var(--font-label); } dd { margin: 0; font-size: 14px; }
  .foot { display: flex; flex-wrap: wrap; align-items: center; gap: 2px 10px; margin-top: 10px; font-size: 12.5px; color: var(--ink-2); }
  .foot .at { margin-left: auto; } .foot button { color: var(--accent); height: 28px; line-height: 28px; }
  .foot button:hover { color: var(--strong); }
  .empty { color: var(--ink-2); margin: 0; }
  @media (max-width: 480px) { .main { flex-direction: column; } }
`;

const fullOf = ({ group, name }) => [group, name].filter(Boolean).join(' · ');
const count = (n) => (n >= 1_000_000 ? `${Math.round(n / 100_000) / 10}M` : n >= 10_000 ? `${Math.round(n / 1000)}k` : n >= 1000 ? `${Math.round(n / 100) / 10}k` : String(n));

/**
 * @param dial (ctx) => ({ programs, aims, rest, tau, paint, from, tell(view, 换了哪家), open(view) })，画那只表盘；前几样同 createView
 * @param hands (t) => [每周那个叫什么, 五小时那个叫什么]，写在数字下面，图上哪个是哪个才对得上
 * @param out  面板右边比输入框多出去多少
 */
export function quotaPanel({ fonts = [], css = '', dial, out = 6, hands = (t) => [t('外圈', 'Outer ring'), t('内圈', 'Inner ring')] }) {
  return {
    slot: 'pane',
    css: PANEL_CSS + CSS + css,
    mount(ctx, first) {
      const who = ctx.el('div.who');
      const tabs = ctx.el('div.tabs', { role: 'tablist' });
      const head = ctx.el('div.head', {}, who, tabs);
      const face = ctx.el('div.dial', { 'aria-hidden': 'true' });
      const nums = ctx.el('div.nums');
      const facts = ctx.el('dl.facts');
      const again = ctx.el('button', { type: 'button' });
      const note = ctx.el('span');
      const at = ctx.el('span.at');
      const main = ctx.el('div.main', {}, face, nums);
      const box = ctx.el('section.pop', { role: 'dialog' }, head, main, facts, ctx.el('div.foot', {}, note, at, again));
      ctx.root.append(box);
      let view = first;
      const hand = dial(ctx, () => view);
      const scene = createView(ctx, face, hand);
      const free = useFonts(ctx, fonts, () => scene.draw());
      const door = createDoor(ctx, box, scene, () => { hand.open?.(view); scene.show(hand.from?.()); });
      ctx.on(tabs, 'click', (event) => { const id = event.target.closest('[data-pick]')?.dataset.pick; if (id) ctx.do.tab(id); });
      ctx.on(again, 'click', () => ctx.do.refresh());

      const figure = (ring, i, all) => ctx.el(`div.num${ring.low ? '.low' : ''}`, {},
        ctx.el('b', { text: ring.left ?? '—' }, ring.left !== null && ctx.el('em', { text: '%' })),
        ctx.el('span', { text: ctx.t(`${fullOf(ring)}剩余`, `left · ${fullOf(ring)}`) }),
        ctx.el('small', { text: [all.length > 1 && hands(ctx.t)[1 - i], ring.resets].filter(Boolean).join(ctx.t('，', ' · ')) }));
      const spare = (ring) => (ring.left === null ? '—' : ctx.t(`${view.words.left} ${ring.left}%`, `${ring.left}% ${view.words.left}`));
      const hint = (ring) => [ring.resets, ring.at].filter(Boolean).join(' · ');
      /** 圈外的小字：几个窗口合用一池的，组名写一次，下面一行列完，短的在前，和大数字一个次序。 */
      const small = (rest) => [...Map.groupBy(rest, (ring) => ring.group ?? ring)].map(([group, rings]) => (group === rings[0]
        ? ctx.el(`div.more${group.low ? '.low' : ''}`, { title: hint(group) }, ctx.el('span', { text: group.name }), ctx.el('b', { text: spare(group) }))
        : ctx.el('div.pool', {}, ctx.el('p', { text: ctx.t(`${group} 剩余`, `${group} · left`) }), ctx.el('div', {}, [...rings].reverse().map((ring) => ctx.el(`span${ring.low ? '.low' : ''}`, { title: hint(ring) }, ring.name, ctx.el('b', { text: ring.left === null ? '—' : `${ring.left}%` })))))));
      function fill() {
        const { words, session, rings } = view;
        box.setAttribute('aria-label', words.title);
        head.hidden = !view.tabs.length;
        who.textContent = view.tabs.find((tab) => tab.on)?.name ?? '';
        // 图标分不清时才跟着字：同名的写是哪来的，两家看着一样的写名字。
        const alike = (tab) => view.tabs.some((other) => other.brand !== tab.brand && faceOf(other.brand) === faceOf(tab.brand));
        morph(tabs, view.tabs.map((tab) => {
          const text = tab.tail ?? (alike(tab) ? tab.brand : null);
          return ctx.el('button', { type: 'button', role: 'tab', 'data-pick': tab.id, 'aria-selected': String(tab.on), 'aria-label': tab.name, title: tab.name }, badge(ctx, tab.brand, text === tab.brand), text && ctx.el('span', { text }));
        }));
        nums.replaceChildren(...[
          ...[...rings].reverse().map(figure), // 五小时在上，每周在下
          ...small(view.rest),
          view.balance && ctx.el('div.num', {}, ctx.el('span', { text: words.balance }), ctx.el('b.words', { text: view.balance.text })),
          view.balance?.spent && ctx.el('div.more', {}, ctx.el('span', { text: words.spent }), ctx.el('b', { text: view.balance.spent })),
          view.note && ctx.el('p.empty', { text: view.note }),
        ].filter(Boolean));
        const fact = (name, value) => ctx.el('div', {}, ctx.el('dt', { text: name }), ctx.el('dd', { text: value ?? '—' }));
        facts.replaceChildren(
          fact(words.speed, session.speed === null ? null : `${session.speed} token/s`),
          fact(words.cache, session.cache === null ? null : `${session.cache}%`),
          fact(words.used, session.used === null ? null : session.size ? `${count(session.used)} / ${count(session.size)}` : count(session.used)),
        );
        note.textContent = session.toCompact ? `${words.toCompact} ${count(session.toCompact)}` : '';
        // 两个圈多半同一刻测的，写一次就够；不是同一刻就都写。
        const times = [...new Set([...rings.map((ring) => ring.at), view.balance?.at].filter(Boolean))];
        at.textContent = times.join(' · ');
        again.textContent = words.refresh;
      }
      const lay = () => layPanel(ctx, box, 440, out);
      // 面板是靠底边摆的，哪页高一点，页签就往上跑。所以开着的时候中间这块只长高、不缩回去，来回翻页签不挪窝。
      let tall = 0;
      const steady = (fresh) => { main.style.minHeight = ''; tall = Math.max(fresh ? 0 : tall, main.offsetHeight); main.style.minHeight = `${tall}px`; };
      watchScale(ctx, () => scene.draw());
      return {
        update(next, before) {
          const moved = Boolean(before?.open) && next.open && before.tabs.find((tab) => tab.on)?.id !== next.tabs.find((tab) => tab.on)?.id;
          view = next;
          if (next.open) { fill(); lay(); steady(!before?.open); }
          door.set(next.open);
          if (next.open && before?.open) { hand.tell?.(next, moved); scene.poke(); }
        },
        place() { lay(); steady(true); scene.draw(); },
        recolor() { scene.draw(); },
        sleep(value) { scene.sleep(value); },
        unmount() { scene.hide(); free(); },
      };
    },
  };
}

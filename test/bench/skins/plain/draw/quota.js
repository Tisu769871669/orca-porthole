// 朴素画法：每家一页，每个窗口一行，写明剩多少、几时重置、几点测的。
import { BOX, STEADY, keepButtons, layBox } from '../box.js';

export default {
  slot: 'pane',
  css: `${BOX}${STEADY}
    .tabs { display: flex; flex-wrap: wrap; gap: 4px; align-items: center; }
    button { all: unset; cursor: pointer; padding: 3px 9px; border-radius: var(--round-full); color: var(--ink-2); }
    button:hover { background: var(--raised); }
    button[aria-selected=true] { background: var(--raised); color: var(--ink); font-weight: 600; }
    .again { margin-left: auto; }
    .line { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 2px 12px; padding: 6px 0; border-top: 1px solid var(--line); margin-top: 6px; }
    .line b { font-family: var(--font-number); } .low b { color: var(--warn); }
    small { flex-basis: 100%; color: var(--ink-3); font-size: var(--text-1); }
    .note { color: var(--ink-2); }
  `,
  mount(ctx) {
    const tabs = ctx.el('div.tabs', { role: 'tablist' });
    const lines = ctx.el('div');
    const note = ctx.el('p.note');
    const box = ctx.el('div.box', { role: 'dialog' }, tabs, lines, note);
    ctx.root.append(box);
    ctx.on(tabs, 'click', (event) => {
      if (event.target.closest('.again')) ctx.do.refresh();
      else if (event.target.dataset.pick) ctx.do.tab(event.target.dataset.pick);
    });
    const line = (name, value, small, low) => ctx.el(`div.line${low ? '.low' : ''}`, {}, ctx.el('span', { text: name }), ctx.el('b', { text: value }), small && ctx.el('small', { text: small }));
    return {
      update(view) {
        box.hidden = !view.open;
        if (!view.open) return;
        const { words, session } = view;
        box.setAttribute('aria-label', words.title);
        keepButtons(ctx, tabs, [
          ...view.tabs.map((tab) => ({ key: tab.id, attrs: { role: 'tab', 'data-pick': tab.id, 'aria-selected': String(tab.on) }, parts: [['span', tab.name]] })),
          { key: 'again', attrs: { class: 'again' }, parts: [['span', words.refresh]] },
        ]);
        const thousands = (x) => `${Math.round(x / 100) / 10}k`;
        lines.replaceChildren(
          ...[...view.rings, ...view.rest].map((ring) => line([ring.group, ring.name].filter(Boolean).join(' · '), ring.left === null ? '—' : `${words.left} ${ring.left}%`, [ring.resets, ring.at].filter(Boolean).join(' · '), ring.low)),
          ...(view.balance ? [line(words.balance, view.balance.text, view.balance.at)] : []),
          ...(view.balance?.spent ? [line(words.spent, view.balance.spent, '')] : []),
          ...[
            session.used !== null && [words.used, session.size ? `${thousands(session.used)} / ${thousands(session.size)}` : thousands(session.used)],
            session.toCompact !== null && [words.toCompact, thousands(session.toCompact)],
            session.speed !== null && [words.speed, `${session.speed} token/s`],
            session.cache !== null && [words.cache, `${session.cache}%`],
          ].filter(Boolean).map(([name, value]) => line(name, value)),
        );
        note.textContent = view.note ?? '';
        layBox(ctx, box, 340);
      },
      place: () => layBox(ctx, box, 340),
    };
  },
};

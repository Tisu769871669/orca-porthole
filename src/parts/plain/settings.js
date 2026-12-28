// 入口和设置面板的朴素画法。只用中性的颜色，没有皮肤也看得清；键盘停在哪项由 data-aim 说。
export default {
  slot: 'window',
  css: `
    .entry { all: unset; position: absolute; display: flex; align-items: center; justify-content: center; gap: 6px; pointer-events: auto; cursor: pointer;
      font-size: var(--text-2); color: var(--ink-2); border-radius: var(--round-2); white-space: nowrap; overflow: hidden; }
    .entry:hover, .entry[aria-expanded=true] { color: var(--ink); background: var(--raised); }
    .ring { flex: none; width: 13px; height: 13px; border: 2px solid currentColor; border-radius: 50%; }
    .entry[data-on=true] .ring { background: radial-gradient(circle, var(--accent) 35%, transparent 40%); }
    .box { position: absolute; width: min(380px, calc(100vw - 16px)); max-height: calc(100vh - 80px); overflow-y: auto; overscroll-behavior: contain; pointer-events: auto;
      padding: var(--space-4); background: var(--surface); border: 1px solid var(--line-strong); border-radius: var(--round-3); box-shadow: var(--shadow); font-size: var(--text-2); }
    .row { display: grid; grid-template-columns: 84px 1fr; align-items: start; gap: var(--space-3); padding: 7px 0; border-top: 1px solid var(--line); }
    .row.head { border: 0; padding-top: 0; }
    .name { color: var(--ink-2); padding: 4px 0; }
    .head .name { font-size: var(--text-4); font-weight: 600; color: var(--ink); }
    .picks { display: flex; flex-wrap: wrap; gap: 4px; justify-content: flex-end; }
    .picks button { all: unset; cursor: pointer; padding: 3px 9px; border: 1px solid var(--line); border-radius: var(--round-full); color: var(--ink-2); }
    .picks button:hover { border-color: var(--line-strong); color: var(--ink); }
    .picks button[aria-pressed=true] { background: var(--accent); border-color: var(--accent); color: var(--on-accent); }
    .picks button[data-aim] { outline: 2px solid var(--ink); outline-offset: 1px; }
    .note { margin: 6px 0 0; color: var(--fail); font-size: var(--text-1); line-height: 1.5; }
  `,
  mount(ctx) {
    const label = ctx.el('span');
    const entry = ctx.el('button.entry', { type: 'button', 'aria-haspopup': 'dialog' }, ctx.el('span.ring'), label);
    const box = ctx.el('div.box', { role: 'dialog' });
    ctx.root.append(entry, box);
    ctx.on(entry, 'click', () => ctx.do.toggle());
    ctx.on(box, 'click', (event) => { const id = event.target.dataset?.pick; if (id) ctx.do.pick(id); });
    const lay = () => {
      const spot = ctx.place.entry;
      entry.hidden = !spot;
      if (!spot) return;
      const pane = ctx.place.pane;
      Object.assign(entry.style, { left: `${spot.left}px`, top: `${spot.top + 4}px`, width: `${spot.width}px`, height: `${spot.height - 8}px` });
      label.hidden = spot.width < 60;
      const width = Math.min(380, pane.width - 16);
      const left = Math.max(8, Math.min(spot.left + spot.width - width, pane.width - width - 8));
      Object.assign(box.style, { left: `${left}px`, top: spot.edge === 'top' ? `${spot.top + spot.height + 4}px` : 'auto', bottom: spot.edge === 'top' ? 'auto' : `${pane.height - spot.top + 4}px` });
    };
    return {
      update(view) {
        entry.dataset.on = String(view.on);
        entry.title = view.open ? view.words.close : view.words.open;
        entry.setAttribute('aria-expanded', String(view.open));
        label.textContent = view.title;
        box.hidden = !view.open;
        box.setAttribute('aria-label', view.title);
        if (view.open) {
          const pick = (id, text, on) => ctx.el('button', { type: 'button', text, 'data-pick': id, 'aria-pressed': String(on), 'data-aim': id === view.aim });
          const row = (name, ...picks) => ctx.el('div.row', {}, ctx.el('div.name', { text: name }), ctx.el('div.picks', {}, ...picks));
          const many = (item, group) => row(group.name, ...group.options.map((one) => pick(`${item}:${one.value}`, one.label, one.on)));
          const flip = (item, name, on) => row(name, pick(item, on ? view.words.on : view.words.off, on));
          const head = flip('on', view.title, view.on);
          head.classList.add('head');
          const wrong = view.skins.filter((item) => item.error);
          const top = box.scrollTop;
          box.replaceChildren(
            head,
            row(view.words.skin, ...view.skins.map((item) => pick(`skin:${item.id}`, item.name + (item.error ? ' ✕' : ''), item.on))),
            ...wrong.map((item) => ctx.el('p.note', { text: `${item.name}：${item.error}` })),
            row(view.follow.name, ...view.skies.map((item) => pick(`sky:${item.id}`, item.name, item.on)), ...view.follow.options.map((one) => pick(`follow:${one.value}`, one.label, one.on))),
            many('motion', view.motion), flip('buddies', view.buddies.name, view.buddies.value), many('show', view.show), many('picker', view.picker), many('language', view.language),
            ...(view.saved ? [ctx.el('p.note', { text: view.saved })] : []),
          );
          box.scrollTop = top;
        }
        lay();
      },
      place: lay,
    };
  },
};

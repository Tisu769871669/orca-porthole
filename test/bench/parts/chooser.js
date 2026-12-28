// 测试用的换皮肤入口。always：总开关关了、皮肤挂不上时它也在，好让人换一套。
export default {
  id: 'chooser',
  scope: 'window',
  needs: ['skins', 'settings', 'language'],
  always: true,
  view: ({ skins, settings }, { t }) => ({
    on: settings.enabled,
    error: skins.error,
    list: skins.list.map((item) => ({ id: item.id, name: t(item.name.zh, item.name.en), current: item.id === skins.current, error: item.error })),
  }),
  actions: ({ set }) => ({ pick: (id) => set('skin', id) }),
  fallback: {
    slot: 'overlay',
    css: `
      .box { position: absolute; right: 12px; bottom: 34px; padding: 8px; pointer-events: auto;
        background: var(--raised); border: 1px solid var(--line); border-radius: var(--round-2); font-size: var(--text-1); }
      .list { display: grid; gap: 4px; }
      button { all: unset; cursor: pointer; padding: 2px 6px; color: var(--ink-2); }
      button[data-current] { color: var(--accent); }
      p { margin: 0; max-width: 220px; color: var(--fail); }
    `,
    mount(ctx) {
      const list = ctx.el('div.list');
      const wrong = ctx.el('p');
      const box = ctx.el('div.box', {}, list, wrong);
      ctx.root.append(box);
      // 按钮会增减，监听只挂一次，挂在外面。
      ctx.on(box, 'click', (event) => { const id = event.target.dataset.id; if (id) ctx.do.pick(id); });
      return {
        update(view) {
          // 还在的按钮留着，只改字和记号。换完皮肤名单马上会再推来一次，要是整排重建，正按着的那一下就丢了。
          const had = new Map([...list.children].map((node) => [node.dataset.id, node]));
          const nodes = view.list.map((item) => {
            const node = had.get(item.id) ?? ctx.el('button', { 'data-id': item.id });
            const text = item.name + (item.error ? ' ✕' : '');
            if (node.textContent !== text) node.textContent = text;
            node.toggleAttribute('data-current', item.current);
            return node;
          });
          if (nodes.length !== list.children.length || nodes.some((node, i) => node !== list.children[i])) list.replaceChildren(...nodes);
          wrong.textContent = view.error ?? '';
        },
      };
    },
  },
};

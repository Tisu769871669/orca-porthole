// 朴素画法：输入框上沿一道线说时刻，线上一截深色说上下文，左下角把每个字段原样写出来。
export default {
  slot: 'under',
  css: `
    .line { position: absolute; height: 2px; background: var(--line-strong); }
    .line[data-now=think] { background: var(--think); } .line[data-now=write] { background: var(--write); }
    .line[data-now=wait] { background: var(--wait); } .line[data-now=done] { background: var(--done); } .line[data-now=fail] { background: var(--fail); }
    .used { position: absolute; height: 6px; background: var(--accent); opacity: 0.5; }
    .used[data-full] { background: var(--full); opacity: 1; }
    .words { position: absolute; font: var(--text-1) var(--font-number); color: var(--ink-3); white-space: nowrap; }
  `,
  mount(ctx) {
    ctx.hide('input-back');
    const line = ctx.el('div.line');
    const used = ctx.el('div.used');
    const words = ctx.el('div.words');
    ctx.root.append(used, line, words);
    let seen = null;
    const lay = () => {
      const { frame, pane } = ctx.place;
      for (const node of [line, used, words]) node.style.display = frame ? '' : 'none';
      if (!frame) return;
      Object.assign(line.style, { left: `${frame.left}px`, top: `${frame.top - 3}px`, width: `${frame.width}px` });
      Object.assign(used.style, { left: `${frame.left}px`, top: `${frame.top - 9}px`, width: `${frame.width * (seen.level ?? 0) / 100}px` });
      Object.assign(words.style, { left: `${frame.left}px`, top: `${Math.min(frame.top + frame.height + 2, pane.height - 14)}px` });
    };
    return {
      update(view) {
        seen = view;
        line.dataset.now = view.now;
        used.toggleAttribute('data-full', view.full);
        words.textContent = `now=${view.now} ask=${view.ask} button=${view.button} level=${view.level} full=${view.full} flow=${view.flow}`;
        lay();
      },
      place: () => { if (seen) lay(); },
    };
  },
};

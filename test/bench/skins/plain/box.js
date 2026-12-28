// 几个画法共用的：面板的框，和一排留着不重建的按钮。
export const BOX = `
  .box { position: absolute; pointer-events: auto; overflow-y: auto; overscroll-behavior: contain; padding: var(--space-4); font-size: var(--text-2);
    background: var(--surface); border: 1px solid var(--line-strong); border-radius: var(--round-3); box-shadow: var(--shadow); }
  .note { margin: var(--space-3) 0 0; color: var(--fail); font-size: var(--text-1); }
  .note:empty { display: none; }
`;

/** 框贴着输入框上沿，靠右对齐，窄了就缩。 */
export function layBox(ctx, box, wide) {
  const { frame, pane } = ctx.place;
  if (!frame) return;
  const width = Math.min(wide, pane.width - 16);
  Object.assign(box.style, {
    width: `${width}px`, left: `${Math.max(8, Math.min(frame.left + frame.width - width, pane.width - width - 8))}px`,
    bottom: `${pane.height - frame.top + 8}px`, maxHeight: `${Math.max(120, frame.top - 24)}px`,
  });
}

/** 里面的字不接鼠标，按下时点中的才总是按钮自己，字随便换。 */
export const STEADY = 'button > * { pointer-events: none; }';

/**
 * 照 list 摆好一排按钮，编号还在的就用原来那个，只改变了的字和属性。
 * 一直在变的画面都要这样：正按着的、停着焦点的按钮被换掉，这一下点击、焦点和悬停提示就都没了。挪动也算换掉，所以位置对的不碰。
 * list 每项 { key, attrs, parts: [[标签, 字], …] }，同一个 key 的标签要一直一样。
 */
export function keepButtons(ctx, row, list) {
  const had = new Map([...row.children].map((node) => [node.dataset.key, node]));
  for (const [key, node] of had) if (!list.some((item) => item.key === key)) node.remove();
  let next = row.firstElementChild;
  for (const { key, attrs, parts } of list) {
    const node = had.get(key) ?? ctx.el('button', { type: 'button', 'data-key': key }, ...parts.map(([tag]) => ctx.el(tag)));
    if (node === next) next = next.nextElementSibling;
    else row.insertBefore(node, next);
    for (const [name, value] of Object.entries(attrs)) {
      if (value === false) node.removeAttribute(name);
      else if (node.getAttribute(name) !== String(value)) node.setAttribute(name, value);
    }
    parts.forEach(([, text], i) => { const [now, wanted] = [node.children[i], String(text ?? '')]; if (now.textContent !== wanted) now.textContent = wanted; });
  }
}

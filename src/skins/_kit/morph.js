/**
 * 把一排东西换成新的样子，但留着原来的节点：同一个编号的只改变了的属性和里面的字。
 * 数字每半秒变一次的地方（速率）要是整排重建，按下和松手之间节点被换掉，那一下点击就丢了，焦点和悬停提示也会掉。
 * @param next 新画好的一排元素，按 data-key 或 data-pick 认，一排里不能重
 */
export function morph(parent, next) {
  const keyOf = (node) => `${node.tagName} ${node.dataset?.key ?? node.dataset?.pick ?? node.textContent}`;
  const old = new Map([...parent.children].map((node) => [keyOf(node), node]));
  const row = next.map((fresh) => {
    const node = old.get(keyOf(fresh));
    if (!node) return fresh;
    old.delete(keyOf(fresh));
    for (const { name } of [...node.attributes]) if (name !== 'hidden' && !fresh.hasAttribute(name)) node.removeAttribute(name); // hidden 归 ctx.fit 管
    for (const { name, value } of fresh.attributes) if (node.getAttribute(name) !== value) node.setAttribute(name, value);
    if (node.innerHTML !== fresh.innerHTML) node.replaceChildren(...fresh.childNodes);
    return node;
  });
  for (const node of old.values()) node.remove();
  row.forEach((node, i) => { if (parent.children[i] !== node) parent.insertBefore(node, parent.children[i] ?? null); });
}

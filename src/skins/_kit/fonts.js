// 字体要登记在整个页面上，写在 Shadow DOM 里的 @font-face 浏览器不认。几个部件共用一份，最后一个用的人收走。
const USERS = Symbol.for('skin-font-users');

/** @param faces [[名字, 素材文件, { weight, style }], …] @returns 收尾，在 unmount 里叫 */
export function useFonts(ctx, faces, loaded = () => {}) {
  const doc = ctx.root.host.ownerDocument;
  const mine = faces.map(([family, file, how = {}]) => {
    let face = [...doc.fonts].find((item) => item[USERS] && item.family.replaceAll('"', '') === family);
    if (!face) {
      face = new doc.defaultView.FontFace(family, `url(${ctx.url(file)})`, how);
      face[USERS] = 0;
      doc.fonts.add(face);
    }
    face[USERS] += 1;
    return face;
  });
  let there = true;
  Promise.all(mine.map((face) => face.load())).then(() => { if (there) loaded(); }, () => {}); // 没载成就用后备字体
  return () => {
    there = false;
    for (const face of mine) { face[USERS] -= 1; if (!face[USERS]) doc.fonts.delete(face); }
  };
}

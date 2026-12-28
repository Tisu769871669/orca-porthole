// 模型名写在图上时短一点：上面已经写着哪家了，“Claude Opus 5.6 (1M context)” 就写 “Opus 5.6”，括号里的附注另起一行小字。全名在说明那行和提示里。

/** @returns {{ name, note }} note 没有就是空的 */
export function shortName(full, vendor) {
  const rest = vendor && full.toLowerCase().startsWith(`${vendor.toLowerCase()} `) ? full.slice(vendor.length + 1).trim() : full;
  const [, name, note] = /^(.*\S)\s*[(（]([^()（）]{1,24})[)）]$/.exec(rest) ?? [null, rest || full, ''];
  return { name, note };
}

const wide = (text, size) => [...text].reduce((sum, char) => sum + (char.charCodeAt(0) > 0x2e7f ? size : size * 0.57), 0);

/** 图上大概占多宽：汉字算一个字宽，别的算半个多一点。只用来排位置，真放不下时还有省略号。 */
export function nameWidth(full, vendor) {
  const { name, note } = shortName(full, vendor);
  return Math.max(wide(name, 13), wide(note, 12));
}

/** 一批名字该照多宽排：个别特别长的不算，让它自己省略。 */
export function usualWidth(groups, least, most) {
  const all = groups.flatMap((group) => group.models.map((model) => nameWidth(model.name, group.vendor))).sort((a, b) => a - b);
  return Math.min(most, Math.max(least, all[Math.floor((all.length - 1) * 0.92)] ?? 0));
}

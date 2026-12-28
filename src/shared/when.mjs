// 时间写成人话：几时重置、几点测的。

/** “2 小时 44 分后重置”。写到最大的两个单位。 */
export function resetText(resetsAt, now, t) {
  if (!resetsAt) return null;
  const minutes = Math.ceil((resetsAt - now) / 60_000);
  if (minutes <= 0) return t('刚重置，等新读数', 'Just reset, waiting for a reading');
  const [days, hours, rest] = [Math.floor(minutes / 1440), Math.floor((minutes % 1440) / 60), minutes % 60];
  const zh = days ? `${days} 天${hours ? ` ${hours} 小时` : ''}` : hours ? `${hours} 小时${rest ? ` ${rest} 分` : ''}` : `${rest} 分钟`;
  const en = days ? `${days}d${hours ? ` ${hours}h` : ''}` : hours ? `${hours}h${rest ? ` ${rest}m` : ''}` : `${rest}m`;
  return t(`${zh}后重置`, `Resets in ${en}`);
}

/** 这个数是几点测的。exact 为 false 时只知道不晚于那一刻。 */
export function measuredText({ at, exact }, now, t) {
  if (!at) return null;
  const minutes = Math.floor((now - at) / 60_000);
  const two = (x) => String(x).padStart(2, '0');
  const date = new Date(at);
  const clock = `${two(date.getHours())}:${two(date.getMinutes())}`;
  const day = `${date.getMonth() + 1}/${date.getDate()}`;
  const near = minutes < 1 ? t('刚刚', 'just now') : minutes < 60 ? t(`${minutes} 分钟前`, `${minutes} min ago`) : null;
  const when = near ?? (minutes < 1440 ? clock : `${day} ${clock}`);
  return exact ? t(`${when}测的`, `Measured ${when}`) : t(`不晚于 ${near ?? when}`, `As of ${when} or earlier`);
}

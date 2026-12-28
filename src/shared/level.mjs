// 上下文满没满、出字算多快。纯计算，好单独测。
// 每个部件各打包一份自己用到的，所以按谁用拆成小文件，别并回去。

export const FULL_AT = 75; // 上下文超过这么多，就该 /compact 了

export const levelOf = (context) => (Number.isFinite(context?.percent) ? Math.min(100, Math.max(0, Math.round(context.percent))) : null);
export const isFull = (level) => level !== null && level > FULL_AT;

const BRISK = 70; // 每秒这么多 token 就算很快了
/** 出字快慢 0–1，按 0.05 一格，免得小数点一跳就重画。刚开口还没量到时先当中等。 */
export function flowOf(moment, speed) {
  if (moment?.name !== 'write') return null;
  const rate = speed?.now ?? speed?.average;
  if (!Number.isFinite(rate)) return 0.5;
  return Math.round((1 - Math.exp(-rate / BRISK * 1.6)) * 20) / 20;
}

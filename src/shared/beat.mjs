// 整拍：一秒 24 拍，从页面打开那一刻数起。几处画面同时在动时都落在整拍上，浏览器合成一次就够，不用各要各的一帧。
// 每秒画 24、12、8、6、4、3、2、1 次的都踩得上，48 次是半拍。伙伴的动作每秒 12 格，正好两拍一格。
export const BEAT_MS = 1000 / 24;
export const EARLY_MS = 6; // 提前一点醒来，正好赶上那一帧

/** 现在走到第几格（一格 gap 毫秒）。差一点点就到的算到了。 */
export const beatAt = (now, gap = BEAT_MS) => Math.floor((now + EARLY_MS) / gap);

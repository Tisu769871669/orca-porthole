// 出字速度和用量的算法，纯函数和小计数器。

const CJK = /[\u3000-\u30ff\u3400-\u9fff\uac00-\ud7af\uf900-\ufaff\uff00-\uffef]/;

/** 一段文字大约多少 token。会话流里没有逐字的 token 数，只能估。 */
export function estimateTokens(text) {
  let tokens = 0;
  for (const char of text ?? '') tokens += CJK.test(char) ? 0.87 : /\s/.test(char) ? 0.22 : 0.27;
  return tokens;
}

const WINDOW_MS = 3000;
const GAP_MS = 1200; // 停这么久就不算在出字

export function createSpeedMeter() {
  let samples = [];
  let total = 0;
  let writingMs = 0;
  let lastAt = null;
  return {
    /** 又出了一段字。 */
    add(text, now) {
      const tokens = estimateTokens(text);
      if (!tokens) return;
      if (lastAt !== null && now - lastAt < GAP_MS) writingMs += now - lastAt;
      lastAt = now;
      total += tokens;
      samples.push([now, tokens]);
      samples = samples.filter(([at]) => now - at <= WINDOW_MS);
    },
    writing: (now) => lastAt !== null && now - lastAt < GAP_MS,
    /** 还有多久会被当成停笔；没在出字返回 null。 */
    idleIn: (now) => (lastAt !== null && now - lastAt < GAP_MS ? GAP_MS - (now - lastAt) : null),
    /** 最近几秒的速度，token/秒；样本太短先不报。 */
    now(now) {
      const recent = samples.filter(([at]) => now - at <= WINDOW_MS);
      if (recent.length < 3) return null;
      const span = Math.max(recent.at(-1)[0] - recent[0][0], 1);
      if (span < 400) return null;
      return round1((recent.slice(1).reduce((sum, [, tokens]) => sum + tokens, 0) * 1000) / span);
    },
    /** 这一轮只算真正在出字的时间。 */
    average: () => (writingMs >= 500 ? round1((total * 1000) / writingMs) : null),
    reset() {
      samples = [];
      total = 0;
      writingMs = 0;
      lastAt = null;
    },
  };
}

const round1 = (x) => Math.round(x * 10) / 10;
const count = (x) => (Number.isFinite(x) && x >= 0 ? x : null);

/** Orca 的上下文事实 → { used, size, percent, estimated }，读不到就是 null。 */
export function readContext(facts) {
  const { used, window } = facts ?? {};
  if (!used) return null;
  if (used.kind === 'report') {
    return { used: count(used.usedTokens), size: count(used.windowTokens), percent: Math.round(used.percentage), estimated: false };
  }
  if (used.kind === 'percentage') return { used: null, size: null, percent: Math.round(used.percentage), estimated: false };
  if (used.kind !== 'estimate' || !used.usage) return null;
  const tokens = inputTokens(used.usage);
  const size = count(window?.tokens);
  return { used: tokens, size, percent: size ? Math.round((tokens / size) * 100) : null, estimated: true };
}

const inputTokens = (usage) => (count(usage.inputTokens) ?? 0) + (count(usage.cacheCreationInputTokens) ?? 0) + (count(usage.cacheReadInputTokens) ?? 0);

/** 最近一次回复里，读到的内容有多少来自缓存。一个缓存数字都没有时不说 0%，说不知道。 */
export function readCache(facts) {
  const usage = facts?.used?.kind === 'estimate' ? facts.used.usage : null;
  if (!usage) return null;
  const read = count(usage.cacheReadInputTokens) ?? 0;
  const made = count(usage.cacheCreationInputTokens) ?? 0;
  const all = inputTokens(usage);
  if (!all || (!read && !made)) return null;
  return { percent: round1((read / all) * 100), read, total: all };
}

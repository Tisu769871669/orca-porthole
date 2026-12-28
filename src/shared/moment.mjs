// 现在是哪个时刻。只看事实，不碰界面，好单独测。
//   idle 空闲 · think 思考 · write 出字 · wait 等你 · done 做完 · fail 出错

export const MOMENTS = ['idle', 'think', 'write', 'wait', 'done', 'fail'];
export const DONE_FOR_MS = 6000; // “做完”庆祝这么久就回到空闲

/**
 * @param before { name, since }
 * @param facts  { settling, working, prompt: 'approval'|'question'|null, writing, outcome: 'success'|'failure'|其他|null, tool }
 *               outcome 是最近一轮的结局，不知道就是 null；settling 表示正在交接，先别下结论
 */
export function nextMoment(before, facts, now) {
  const to = (name, extra = {}) => (before.name === name && before.ask === (extra.ask ?? null)
    ? { ...before, tool: extra.tool ?? null }
    : { name, since: now, ask: extra.ask ?? null, tool: extra.tool ?? null });

  if (facts.settling && !facts.prompt) return before;
  if (facts.prompt) return to('wait', { ask: facts.prompt, tool: facts.tool });
  if (facts.working) return to(facts.writing ? 'write' : 'think', { tool: facts.tool });

  const busy = ['think', 'write', 'wait'].includes(before.name);
  if (busy) {
    if (facts.outcome === 'failure') return to('fail');
    // 结局不明（比如终端对话）也算做完；你自己按的停止不庆祝。
    return to(facts.outcome === 'success' || facts.outcome === null ? 'done' : 'idle');
  }
  if (before.name === 'done') {
    // 结局可能比画面晚到一步：先当做完，等说清楚了再改。
    if (facts.outcome === 'failure') return to('fail');
    if (facts.outcome !== null && facts.outcome !== 'success') return to('idle');
    return now - before.since >= DONE_FOR_MS ? to('idle') : before;
  }
  return before.name === 'fail' ? before : to('idle');
}

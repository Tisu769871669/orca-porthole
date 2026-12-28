/** 选模型、选强度共用：先标出“正在换”，换成了就关，没换成就写明原因、面板留着。 */
export async function pickOption(key, value, { act, keep, panel }) {
  keep({ aim: value, busy: value, error: null });
  const reply = await act.choose(key, value);
  keep({ busy: null, error: reply.ok ? null : reply.reason });
  if (reply.ok) panel.close();
}

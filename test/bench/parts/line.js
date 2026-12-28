// 输入框的线，占位用：意思只写这一份，两套测试皮肤各画各的。
export default {
  id: 'line',
  scope: 'chat',
  needs: ['moment', 'input', 'context'],
  view: ({ moment, input, context }) => ({ now: moment.name, button: input.button, level: context?.percent ?? 0 }),
  actions: ({ act }) => ({ send: () => act.send() }),
};

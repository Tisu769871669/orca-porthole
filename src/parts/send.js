// 发送键的样子。点击还是 Orca 自己的按钮在接，这里只说它现在是什么。
export default {
  id: 'send',
  scope: 'chat',
  needs: ['moment', 'input'],
  view: ({ moment, input }) => ({ button: input.button, now: moment.name, ask: moment.ask }),
};

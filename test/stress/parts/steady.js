// 好部件：老老实实写字，并把动作交给测试用。
export default {
  id: 'steady', scope: 'chat', needs: ['moment', 'options'],
  view: ({ moment, options }) => ({ now: moment.name, models: options?.models.length ?? 0 }),
  actions: ({ act }) => ({ choose: (key, value) => act.choose(key, value) }),
};

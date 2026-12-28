// 伙伴的替身：把 agent 名单原样摆出来，最多几只由画法定。
export default {
  id: 'crowd',
  scope: 'window',
  needs: ['agents', 'settings'],
  when: (settings) => settings.buddies,
  view: ({ agents }) => ({ all: agents.list.map(({ id, state, outcome }) => ({ id, state, outcome })) }),
};

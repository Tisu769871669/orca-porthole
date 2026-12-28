// 伙伴：正在看的这个对话一只，一直都在；别的对话里正在干活的才露面，做完就走。最多四只，其余写成数字。
import { levelOf } from '../shared/level.mjs';

const MOST = 4;
const SELF = { idle: 'idle', think: 'busy', write: 'busy', wait: 'waiting', done: 'done', fail: 'idle' };
const OTHER = { start: 'busy', work: 'busy', wait: 'waiting', done: 'done', leave: 'leave' };

const kindOf = (agent) => (agent === 'claude' ? 'claude' : 'other');

export default {
  id: 'buddies',
  scope: 'chat',
  needs: ['agents', 'chat', 'moment', 'context', 'settings', 'language'],
  when: (settings) => settings.buddies,

  view({ agents, chat, moment, context }, { t }) {
    const says = {
      idle: t('等你说话', 'Ready when you are'), busy: t('在干活', 'Working'), waiting: t('等你', 'Needs you'), done: t('做完了', 'Done'), leave: '',
      think: t('在想', 'Thinking'), write: t('在写', 'Writing'), approval: t('等你批准', 'Needs your approval'), question: t('等你回答', 'Has a question'), fail: t('出错了', 'Something went wrong'),
    };
    const me = chat?.id ?? 'self';
    const own = agents.list.find((item) => item.id === me);
    const self = {
      id: me, state: SELF[moment.name], self: true, kind: kindOf(chat?.agent ?? own?.agent),
      title: own?.title || t('这个对话', 'This chat'), say: says[moment.ask ?? moment.name] ?? '',
    };
    const others = agents.list.filter((item) => item.id !== me).map((item) => {
      // 出错的不庆祝，直接走。
      const state = item.state === 'done' && item.outcome === 'failure' ? 'leave' : OTHER[item.state];
      return { id: item.id, state, self: false, kind: kindOf(item.agent), title: item.title, say: says[state] };
    });
    // 名单里等人的排在最前，露面的也先给他们；正要走的不占别人的位置。
    const staying = others.filter((item) => item.state !== 'leave');
    const shown = [...staying, ...others.filter((item) => item.state === 'leave')].slice(0, MOST - 1);
    return { list: [self, ...shown], more: staying.filter((item) => !shown.includes(item)).length, level: levelOf(context) };
  },

  actions: (ctx) => ({
    visit(id) {
      const { chat, agents } = ctx.state;
      if (id === (chat?.id ?? 'self')) return ctx.act.focusInput();
      return ctx.act.openChat(id, agents.list.find((item) => item.id === id)?.host);
    },
  }),
};

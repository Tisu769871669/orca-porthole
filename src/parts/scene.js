// 海、板、山：把“现在是哪个时刻”和“上下文用了多少”交给皮肤去画。
import { flowOf, isFull, levelOf } from '../shared/level.mjs';

export default {
  id: 'scene',
  scope: 'chat',
  needs: ['moment', 'input', 'context', 'speed'],
  view({ moment, input, context, speed }) {
    const level = levelOf(context);
    return { now: moment.name, ask: moment.ask, button: input.button, level, full: isFull(level), flow: flowOf(moment, speed) };
  },
};

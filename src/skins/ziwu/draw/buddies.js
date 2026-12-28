// 猫头鹰站在板的上沿，爪子扣着尺子，沿着它一格一格走；去远处就飞。
import { buddies } from '../../_kit/buddies.js';
import { owl as habits } from '../../_kit/habits.owl.js';
import { platePlace, tickStep } from '../lib/plate.js';

const HOP = 31; // 跳一格大约这么远，画出来的那一跳就是这个长度

export default buddies({
  skin: 'ziwu',
  films: { owl: 'owl.bin' },
  more: { owl: 'owl.more.bin' },
  habits,
  light: 1,
  stand(place) {
    const plate = platePlace(place);
    const { from, to } = plate.ruler;
    const wide = to - from;
    // 落脚的刻度隔几小格一道：画得出来的那些里，离一跳最近的
    const each = tickStep(wide);
    const gap = Math.max(1, Math.round(HOP / (wide / 100) / each)) * each * wide / 100;
    return {
      from: from + 80, self: to - Math.max(36, wide * 0.13), top: plate.y, y: () => plate.y,
      side: null, bay: wide > 120 ? [from + 22, to - 30] : null, notch: { at: from, gap }, count: to - 66, sink: 12,
    };
  },
});

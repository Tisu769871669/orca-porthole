// 伙伴住在海平线上，跟着海面升降，自己到处走。正在看的这个对话是坐在浮木上的小螃蟹，别的在干活的是小海豹。
import { buddies } from '../../_kit/buddies.js';
import { sea as habits } from '../../_kit/habits.sea.js';
import { seaPlace } from '../lib/sea.js';

export default buddies({
  skin: 'qiming',
  films: { seal: 'seal.bin', crab: 'crab.bin' },
  more: { seal: 'seal.more.bin', crab: 'crab.more.bin' },
  habits,
  light: 1,
  // 深色里把环境光压暗、偏蓝：身子沉进夜色，举着灯的那只才最显眼。
  tone: (sky) => (sky.scheme === 'dark' ? { amb: [0.13, 0.19, 0.34], key: [0.5, 0.37, 0.25] } : null),
  stand(place, level, t) {
    const sea = seaPlace(place, (level ?? 0) / 100);
    // 左边让开上下文那几个字；海豹侧身划水时尾巴往左伸出六十多像素
    const from = sea.left + (level === null ? 90 : t(206, 232));
    // 验潮杆再往左还有一段空海面，海豹可以从字底下潜过去；窗口窄就没有
    const side = [62, sea.left - 17 - 66];
    return { from, self: sea.aim - Math.max(130, (sea.aim - sea.left) * 0.2), top: sea.line, y: () => sea.line, side: side[1] - side[0] > 4 ? side : null, count: sea.left };
  },
});

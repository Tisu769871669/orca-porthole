// 墨兔住在主山脊上，脚下有高有低：上坡小步，下坡大步。去别的山头就化成一滴墨飞过去。
import { buddies } from '../../_kit/buddies.js';
import { rabbit as habits } from '../../_kit/habits.rabbit.js';
import { hillPlace, mainRidge, openFrom } from '../lib/hills.js';

export default buddies({
  skin: 'yuanshan',
  films: { rabbit: 'rabbit.bin' },
  more: { rabbit: 'rabbit.more.bin' },
  habits,
  light: -1,
  stand(place) {
    const at = hillPlace(place, 0);
    const y = (x) => mainRidge(at, x) + 1.5;
    const [from, self] = [at.left + 74, at.seal.x - Math.max(118, at.wide * 0.2)];
    const right = Math.max(self, at.seal.x - 92); // 再往右，灯笼就要碰到印了
    const west = Math.min(from, openFrom(at));    // 输入框左边那段空山坡也能去；只有自己一只时用不着，画布不铺过去
    const highest = (a, b) => { let top = Infinity; let low = -Infinity; for (let x = a; x <= b; x += 8) { top = Math.min(top, y(x)); low = Math.max(low, y(x)); } return [top, low]; };
    const [top, low] = highest(Math.min(west, self), right);
    return { from, self, top, deep: low - top, y, side: null, bay: right - west > 90 ? [from - 30, right] : null, wing: west, count: at.left, sink: place.frame.top - 21 - y(at.left) }; // “还有几个”写在左边山体里，提示字上面：右边窄的时候会压着印
  },
});

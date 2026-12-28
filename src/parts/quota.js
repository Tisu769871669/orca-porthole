// 额度面板：一个号一页，哪几份并成一页、谁排前面，后台的 src/daemon/pages.mjs 定好了。
// 外圈是长的那个窗口（每周），里圈是短的（五小时）。每个数都写明几点测的。
import { FULL_AT } from '../shared/level.mjs';
import { GATEWAY, bareOf, nameOf } from '../shared/names.mjs';
import { groupName, isLow, spanOf, windowName } from '../shared/reading.mjs';
import { measuredText, resetText } from '../shared/when.mjs';

const brandOf = (page) => nameOf(bareOf(page.provider));

/** 这一页是哪来的，两页同名时才写。host 是 source：自己配的接口报的，本机登的又明摆着是另一个号。 */
const whence = ({ host, provider }, t) => (host === 'source' ? t('自己的接口', 'Own source') : provider.startsWith(GATEWAY) ? t('网关', 'Gateway') : host === 'local' ? null : t('远端', 'Remote'));

/** 停在哪一页：选过的那页，没选过是这个对话用的那家。几份并到一起、改挂到别的主机，都还认得；都没有才是第一页。 */
function pageOf({ quota, chat }, tab) {
  const pages = quota?.pages ?? [];
  const want = tab ?? `${chat?.host ?? 'local'}|${chat?.agent}`;
  const brand = want.slice(want.indexOf('|'));
  return pages.find(({ ids }) => ids.includes(want)) ?? pages.find(({ ids }) => ids.some((id) => id.endsWith(brand))) ?? pages[0] ?? null;
}

const money = ({ currency, amount }) => {
  try { return new Intl.NumberFormat('en', { style: 'currency', currency, currencyDisplay: 'narrowSymbol' }).format(amount); } catch { return `${amount} ${currency}`; }
};

/** 两个窗口写出来一模一样：用量、时长、重置时间都一样。 */
const twin = (a, b) => a.used === b.used && spanOf(a) === spanOf(b) && Math.abs(a.resetsAt - b.resetsAt) < 60_000;

export default {
  id: 'quota',
  scope: 'chat',
  panel: true,
  needs: ['quota', 'chat', 'context', 'speed', 'cache', 'link', 'panel', 'minute', 'language'],
  start: { tab: null },

  view({ quota, chat, context, speed, cache, link, panel }, { t, mine, now }) {
    const pages = quota?.pages ?? [];
    const page = pageOf({ quota, chat }, mine.tab);
    const tabs = pages.map((item) => {
      const brand = brandOf(item);
      const from = whence(item, t);
      const same = pages.filter((other) => brandOf(other) === brand);
      const nth = same.filter((other) => whence(other, t) === from).indexOf(item);
      const tail = same.length > 1 && from ? `${from}${nth ? ` ${nth + 1}` : ''}` : null;
      return { id: item.id, name: tail ? `${brand} · ${tail}` : brand, brand, tail, on: item === page };
    });
    const slots = (page?.windows ?? []).toSorted((a, b) => spanOf(b) - spanOf(a));
    // 圈只画两个：最短的那个在里圈；外圈优先每周，没有就用最长的。
    const long = slots.find((slot) => slot.name === 'weekly') ?? slots[0];
    const short = slots.find((slot) => slot.name === 'session') ?? slots.findLast((slot) => slot !== long && !twin(slot, long));
    const rings = slots.filter((slot) => slot === long || slot === short);
    const show = (slot) => {
      const left = slot.used === null ? null : Math.max(0, Math.round(100 - slot.used));
      return { group: groupName(slot, t), name: windowName(slot, t), left, low: isLow(left), resets: resetText(slot.resetsAt, now, t), at: measuredText(slot, now, t), exact: slot.exact };
    };
    const rate = speed?.now ?? speed?.average;
    const used = context?.used ?? null;
    const size = context?.size ?? null;
    return {
      open: panel === 'quota',
      tabs,
      rings: rings.map(show),
      // 其余的写成字；和圈上一模一样的不再写一遍
      rest: slots.filter((slot) => !rings.some((ring) => twin(ring, slot))).map(show),
      balance: !slots.length && page?.balance ? { text: page.balance.list.map(money).join('  '), at: measuredText({ at: page.balance.at, exact: true }, now, t), spent: page.balance.spent ? money(page.balance.spent) : null } : null,
      session: {
        speed: Number.isFinite(rate) ? Math.round(rate) : null,
        cache: Number.isFinite(cache?.percent) ? Math.round(cache.percent) : null,
        used, size,
        toCompact: used === null || !size ? null : Math.max(0, Math.round(size * FULL_AT / 100 - used)),
      },
      aim: page?.id ?? null,
      note: page ? null : quota?.known ? t('还没有读到额度', 'No quota readings yet') : t('读不到额度', 'Can’t read quota'),
      words: {
        title: t('额度', 'Quota'), left: t('剩', 'left'), refresh: t('刷新', 'Refresh'), session: t('这个对话', 'This chat'),
        speed: t('速率', 'Speed'), cache: t('缓存命中', 'Cache hits'), used: link === 'lost' ? t('断线前的上下文', 'Context, before disconnect') : t('上下文', 'Context'), toCompact: t('离该 /compact 还有', 'Until /compact'), balance: t('余额', 'Balance'), spent: t('7 天花了', 'Spent in 7 days'),
      },
    };
  },

  actions: (ctx) => {
    const flip = (tab) => ctx.keep({ tab });
    return {
      // 页签没选中的只有图标，方向键走到哪就翻到哪，不用再按回车。
      tab: flip, pick: flip, aim: flip,
      // 打开时就定下停在哪一页：开着的时候又读到别家、几份并到一起，都不跳走。
      opened: () => flip(pageOf(ctx.state, null)?.id ?? null),
      refresh: () => ctx.refreshQuota(),
    };
  },
};

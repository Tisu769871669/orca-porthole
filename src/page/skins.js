// 皮肤在页面里的进出：先备料（代码、图片都到齐、图片解码好），再一口气换上。
// 备料不影响现在这套；备不齐就不换，退回 Orca 原样并说明原因。
// 接连点两套时，总以后点的那套为准：前一套还没换上就不换了，后一套的料谁也不能动。
import { SKIES, checkSeeds, computeTokens } from './kernel/sky.js';

const IMAGE = /^image\/(?!svg)/;

/**
 * @param swap   真的换：(皮肤或 null) → 出错原因或 null，一口气做完
 * @param late   换好以后才送到的素材到了：(名字)
 * @param spread 包住“换”的那一下，可以晚一点才叫它（漫开、等 Orca 的颜色）；first 是说原来什么都没挂
 */
export function createSkins({ win, swap, late = () => {}, spread = (change) => change() }) {
  const staged = new Map(); // build → { build, def, draws: Map, assets: Map }，备着还没换上的
  let turn = 0;             // 第几次要求换。真要换的那一刻不是最后一次了，就不换
  let waiting = null;       // 在等素材的那次
  let moving = null;        // 料齐了、正要换上的那套
  let current = null;

  const stage = (build) => {
    if (!staged.has(build)) staged.set(build, { build, def: null, draws: new Map(), assets: new Map() });
    return staged.get(build);
  };

  /** 只留要换的那套的料，别的都放掉。 */
  function keepOnly(build) {
    for (const [key, skin] of [...staged]) {
      if (key === build) continue;
      staged.delete(key);
      release(skin);
    }
  }

  function drop(item) {
    if (item.url) win.URL.revokeObjectURL(item.url);
    item.bitmap?.close();
  }

  function release(skin) {
    if (!skin || skin === current || skin === moving) return;
    for (const item of skin.assets.values()) drop(item);
    skin.assets.clear();
  }

  async function decode(mime, base64) {
    const bytes = Uint8Array.from(win.atob(base64), (char) => char.charCodeAt(0));
    if (/^(text\/|application\/json)/.test(mime)) return { text: new win.TextDecoder().decode(bytes) };
    if (mime === 'application/octet-stream') return { bytes };
    const blob = new win.Blob([bytes], { type: mime });
    return { url: win.URL.createObjectURL(blob), bitmap: IMAGE.test(mime) ? await win.createImageBitmap(blob) : null };
  }

  function reason(skin, order) {
    if (order.error ?? skin.fault) return order.error ?? skin.fault;
    if (!skin.def || typeof skin.def !== 'object') return '皮肤文件没跑起来';
    const missing = checkSeeds(skin.def.skies);
    if (missing.length) return `天色种子不全：缺 ${missing.length === SKIES.length ? '全部四种' : missing.join('、')}`;
    // 皮肤自己的变量是一个函数，四种天色、深浅都先试算一遍，免得用到半夜才坏。
    for (const from of SKIES) {
      for (const scheme of ['dark', 'light']) {
        try {
          computeTokens(skin.def.skies, { from, to: from, mix: 0, scheme }, { vars: skin.def.vars });
        } catch (error) {
          return `变量算不出来：${error.message}`;
        }
      }
    }
    return null;
  }

  /** 该到的都到了就换；图片还没到，先记下，到齐那一刻再换。 */
  function settle() {
    const order = waiting;
    if (!order) return null;
    const skin = stage(order.build);
    const lacking = order.error ? [] : (order.assets ?? []).filter((name) => !skin.assets.has(name));
    if (lacking.length) return null;
    waiting = null;
    staged.delete(skin.build);
    moving = skin;
    return spread(() => put(order, skin), { first: !current });
  }

  function put(order, skin) {
    if (moving === skin) moving = null;
    if (order.turn !== turn) { // 等的工夫又点了别的，这套不换了
      release(skin);
      return { id: order.id, ok: true, error: null, ms: 0, skipped: true };
    }
    const started = win.performance.now();
    let error = reason(skin, order);
    const before = current;
    current = error ? null : skin;
    try {
      error ??= swap(error ? null : { id: order.id, build: skin.build, skies: skin.def.skies, vars: skin.def.vars, draws: skin.draws, assets: skin.assets });
    } catch (thrown) {
      error = `挂上时出错：${thrown.message}`;
    }
    if (error) {
      current = null;
      swap(null);
      release(skin);
    }
    release(before);
    return { id: order.id, ok: !error, error, ms: Math.round((win.performance.now() - started) * 10) / 10 };
  }

  return {
    stageSkin: (build, def) => { stage(build).def = def; },
    stageDraw: (build, part, painter) => { stage(build).draws.set(part, painter); },
    async stageAsset(build, name, mime, base64) {
      const skin = staged.get(build) ?? (current?.build === build ? current : null);
      if (!skin || skin.assets.has(name)) return null; // 这套已经不要了，晚到的料不收
      let item = {};
      let broken = null;
      try { item = await decode(mime, base64); } catch (error) { broken = `素材 ${name} 打不开：${error.message}`; }
      if (skin === current) { // 不急的那几份，换好以后才来
        if (!broken) { skin.assets.set(name, item); late(name); }
        return null;
      }
      if (staged.get(build) !== skin) { // 解码的工夫已经换成别的了，这份用不上
        drop(item);
        return null;
      }
      skin.assets.set(name, item);
      if (broken) skin.fault ??= broken;
      return settle();
    },
    /** @returns 换好了返回结果；还缺素材返回 null，后台接着一份份送，最后到的那份带回结果 */
    use(order) {
      turn += 1;
      keepOnly(order.build);
      if (current?.build === order.build && !order.error) { // 带着 error 的是后台等不及了，要退回 Orca 原样
        waiting = null;
        keepOnly(null);
        return { id: order.id, ok: true, error: null, ms: 0 };
      }
      waiting = { ...order, turn };
      return settle();
    },
    destroy() {
      turn += 1;
      waiting = null;
      const last = [current, moving];
      current = moving = null;
      last.forEach(release);
      keepOnly(null);
    },
  };
}

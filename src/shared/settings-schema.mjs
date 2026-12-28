// 设置一共 7 项（皮肤和天色算一项），页面和后台都按这一份校验。
export const SETTINGS = {
  enabled: { fallback: true, ok: (v) => typeof v === 'boolean' },
  // null 表示没选过，用排在第一的那套；选过的皮肤后来没了，也先用第一套，名字留着。
  skin: { fallback: null, ok: (v) => v === null || (typeof v === 'string' && /^[a-z][a-z0-9-]{0,39}$/.test(v)) },
  sky: { fallback: 'orca', ok: (v) => ['orca', 'clock', 'dawn', 'day', 'dusk', 'night'].includes(v) },
  motion: { fallback: 'lively', ok: (v) => ['lively', 'calm', 'still'].includes(v) },
  buddies: { fallback: true, ok: (v) => typeof v === 'boolean' },
  readouts: {
    fallback: ['quota', 'speed', 'cache', 'context'],
    ok: (v) => Array.isArray(v) && v.length <= 4 && new Set(v).size === v.length
      && v.every((x) => ['quota', 'speed', 'cache', 'context'].includes(x)),
  },
  modelPicker: { fallback: 'suite', ok: (v) => ['suite', 'orca'].includes(v) },
  language: { fallback: 'auto', ok: (v) => ['auto', 'zh', 'en'].includes(v) },
};

export function defaultSettings() {
  return Object.fromEntries(Object.entries(SETTINGS).map(([key, spec]) => [key, structuredClone(spec.fallback)]));
}

/** 缺的、不认识的、写坏的，都换成默认值；多余的键丢掉。 */
export function cleanSettings(raw) {
  const out = defaultSettings();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  for (const [key, spec] of Object.entries(SETTINGS)) {
    if (Object.hasOwn(raw, key) && spec.ok(raw[key])) out[key] = structuredClone(raw[key]);
  }
  return out;
}

export function isValidSetting(key, value) {
  return Object.hasOwn(SETTINGS, key) && SETTINGS[key].ok(value);
}

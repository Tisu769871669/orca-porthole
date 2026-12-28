// 状态仓：数据只从适配层和后台进来，部件只读。内容没变就不通知，界面也就不重画。

export function same(a, b) {
  if (Object.is(a, b)) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || !a || !b) return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  const keys = Object.keys(a);
  return keys.length === Object.keys(b).length && keys.every((key) => Object.hasOwn(b, key) && same(a[key], b[key]));
}

function freeze(value) {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.values(value).forEach(freeze);
    Object.freeze(value);
  }
  return value;
}

export function createStore(initial = {}) {
  const values = freeze({ ...initial });
  let current = values;
  const watchers = new Set();
  return {
    get: (key) => current[key],
    all: () => current,
    set(patch) {
      const changed = Object.keys(patch).filter((key) => !same(current[key], patch[key]));
      if (!changed.length) return changed;
      const next = { ...current };
      for (const key of changed) next[key] = freeze(patch[key]);
      current = Object.freeze(next);
      for (const watch of [...watchers]) watch(changed);
      return changed;
    },
    watch(fn) {
      watchers.add(fn);
      return () => watchers.delete(fn);
    },
  };
}

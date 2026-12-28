// Orca 自己的颜色：读用户现在选的主题，叫配色插件换上皮肤那套，把几项设置写回去。
// 账由后台记（src/daemon/look.mjs），这里只管问和改，不自己做主。
export function createLook({ win }) {
  const raw = async (method, params) => {
    const reply = await win.api.runtime.call({ method, params });
    // 要人批准时，批准用的号码在 error.data 里，得原样带回去，不能只剩一句话。
    if (reply?.ok === false) return { ok: false, code: reply.error?.code ?? null, reason: reply.error?.message ?? reply.error?.code ?? 'Orca 拒绝了', data: reply.error?.data ?? null };
    return { ok: true, result: reply?.result ?? reply };
  };
  const safely = (fn) => async (...args) => { try { return await fn(...args); } catch (error) { return { ok: false, code: null, reason: error.message, data: null }; } };
  /**
   * Orca 界面自己的状态仓。设置要经过它改：从页面直接写 window.api.settings.set，值会存进去，
   * 但 Orca 不通知写的那个窗口，画面会停在旧颜色上，直到刷新。
   * 它在已经加载好的模块里，没有公开约定；网页里列在最前的那几个就有，找到就停，不去碰别的。
   */
  let finding = null;
  const store = () => finding ??= (async () => {
    const urls = [...win.document.querySelectorAll('script[type=module][src], link[rel=modulepreload][href]')].slice(0, 40).map((node) => node.src || node.href);
    for (const url of urls) {
      const found = Object.values(await import(url)).find((value) => {
        try { return typeof value?.getState === 'function' && typeof value.getState()?.updateSettingsOrThrow === 'function'; } catch { return false; }
      });
      if (found) return found;
    }
    return null;
  })().catch(() => null).then((found) => { if (!found) finding = null; return found; }); // 没找到就下次再找，也许只是还没加载完

  return {
    /** 只挑要的那几项设置带走。 */
    async read(names) {
      const all = await win.api.settings.get();
      return {
        scheme: win.document.documentElement.classList.contains('dark') ? 'dark' : 'light',
        settings: Object.fromEntries(names.filter((name) => all[name] !== undefined).map((name) => [name, all[name]])),
      };
    },
    /** @returns seen 为 false 时，值存好了，但这个窗口要刷新一次才看得出 */
    async put(patch) {
      const live = await store();
      if (live) await live.getState().updateSettingsOrThrow(patch);
      else await win.api.settings.set(patch);
      return { seen: Boolean(live) };
    },
    check: async () => ({
      id: 'settings-store', kind: '接口', use: '换回你原来的 Orca 主题时，画面马上跟着变', ok: Boolean(await store()), note: '界面自己的状态仓', miss: '主题照样还原，但要刷新一次窗口才看得出',
    }),
    wear: safely((plugin, colors) => raw('plugins.invokeCommand', { pluginKey: plugin, commandId: 'apply', args: colors })),
    /** 插件平时睡着，叫醒要多花零点几秒。不带颜色叫它一声，它什么都不做，只是醒过来。 */
    warm: safely((plugin) => raw('plugins.invokeCommand', { pluginKey: plugin, commandId: 'apply' })),
    /** 第一次不带号码，Orca 会回“要批准”和它给什么权限；人点头以后带着号码再来一次。 */
    install: safely((path, approval) => raw('plugins.install', { source: { kind: 'local-path', path }, ...(approval ? { approvalFingerprint: approval } : {}) })),
    remove: safely((plugin) => raw('plugins.uninstall', { pluginKey: plugin })),
    list: safely(() => raw('plugins.list', {})),
  };
}

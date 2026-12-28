// Orca 页面里现成的运行时接口：本机一份，每台连着的远端主机一份，用法一样。
import { INTERFACES, lookup } from './anchors.js';

function unwrap(reply) {
  if (reply?.ok === false) throw Object.assign(new Error(reply.error?.message ?? reply.error?.code ?? 'Orca 拒绝了这个请求'), { code: reply.error?.code ?? null });
  return reply?.result ?? reply;
}

const online = (item) => item?.verification === 'verified' && item.transport !== 'disconnected' && !item.retired;

const has = (api, name) => typeof lookup(api, INTERFACES[name].path) === 'function';

export function createOrcaApi(win) {
  const api = () => win.api;

  const local = {
    id: 'local',
    async call(method, params) {
      if (!has(api(), 'call')) throw new Error('没有 runtime.call');
      return unwrap(await api().runtime.call({ method, params }));
    },
    async subscribe(method, params, onEvent, onEnd) {
      if (!has(api(), 'subscribe')) throw new Error('没有 runtime.subscribe');
      const handle = await api().runtime.subscribe({ method, params }, (reply) => {
        if (reply?.ok === false) onEnd(reply.error?.code);
        else onEvent(reply?.result ?? reply);
      });
      return () => handle.unsubscribe();
    },
  };

  const remote = (id) => ({
    id,
    async call(method, params) {
      // background：这是我们自己轮询，别为它唤醒休眠的主机。
      return unwrap(await api().runtimeEnvironments.call({ selector: id, method, params, timeoutMs: 5000, background: true }));
    },
    async subscribe(method, params, onEvent, onEnd) {
      const handle = await api().runtimeEnvironments.subscribe(
        { selector: id, method, params, timeoutMs: 8000, background: true },
        {
          onResponse: (reply) => (reply?.ok === false ? onEnd(reply.error?.code) : onEvent(reply?.result ?? reply)),
          onError: (error) => onEnd(error?.code),
          onClose: () => onEnd('closed'),
        },
      );
      return () => handle.unsubscribe();
    },
  });

  return {
    local,
    /** 本机 + 现在真连着的远端主机。 */
    async hosts() {
      if (!has(api(), 'hosts') || !has(api(), 'remoteCall')) return [local];
      const list = await api().runtimeEnvironments.getStatusSnapshots().catch(() => []);
      return [local, ...(Array.isArray(list) ? list : []).filter(online).map((item) => remote(item.environmentId))];
    },
    /** 哪台远端主机断了、又连上了，Orca 一知道就说：fn(主机号, 连着没有)。返回一个停止函数。 */
    onHost(fn) {
      const stop = has(api(), 'hostChanges') ? api().runtimeEnvironments.onStatusChanged((item) => fn(item?.environmentId, online(item))) : null;
      return () => { if (typeof stop === 'function') stop(); };
    },
    host: (id) => (id === 'local' ? local : remote(id)),
    refreshLimits: async () => { await api().rateLimits?.refresh?.(); },
    rateLimits: () => (has(api(), 'rateLimits') ? api().rateLimits.get() : Promise.resolve(null)),
  };
}

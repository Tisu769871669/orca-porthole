// 部件能让 Orca 做的事。每个动作都回 { ok, reason }，做不到就说为什么，不假装做到了。
import { ANCHORS, find } from './anchors.js';

const done = { ok: true };

function canonical(value) {
  if (value === null || typeof value !== 'object') return JSON.stringify(value ?? null);
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  const keys = Object.keys(value).filter((key) => value[key] !== undefined).sort();
  return `{${keys.map((key) => `${JSON.stringify(key)}:${canonical(value[key])}`).join(',')}}`;
}

// Orca 要求写操作带一份内容摘要，它自己重算一遍，对不上就拒绝。
async function fingerprint(win, method, sessionId, fields) {
  const bytes = new TextEncoder().encode(canonical({ method, sessionId, fields }));
  const hash = new Uint8Array(await win.crypto.subtle.digest('SHA-256', bytes));
  return [...hash].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

export function createActions({ win, orca, language, chatNow, homeOf = () => null }) {
  const t = (zh, en) => (language() === 'zh' ? zh : en);
  const no = (zh, en = zh) => ({ ok: false, reason: t(zh, en) });
  const guard = (fn) => async (...args) => {
    try { return await fn(...args); } catch (error) { return no(error.message); }
  };

  const soon = async (check, ms) => {
    for (const end = win.performance.now() + ms; ;) {
      const seen = check();
      if (seen || win.performance.now() > end) return seen;
      await new Promise((resolve) => win.setTimeout(resolve, 80));
    }
  };

  /** 像真人那样按一下。Orca 的标签只认按下，光有 click 不算。 */
  function press(node) {
    const box = node.getBoundingClientRect();
    const at = { bubbles: true, cancelable: true, composed: true, button: 0, clientX: box.x + Math.min(24, box.width / 2), clientY: box.y + box.height / 2, pointerId: 1, isPrimary: true };
    for (const [Kind, type, buttons] of [['PointerEvent', 'pointerdown', 1], ['MouseEvent', 'mousedown', 1], ['PointerEvent', 'pointerup', 0], ['MouseEvent', 'mouseup', 0], ['MouseEvent', 'click', 0]]) {
      node.dispatchEvent(new win[Kind](type, { ...at, buttons }));
    }
  }

  /**
   * 侧栏里某台远端主机上那个工作区的一行。远端的工作区没有接口能切，只能点它；侧栏只画看得见的几行，
   * 不在就一屏一屏滚着找。没找到就滚回原处。
   */
  async function reveal(tree, hostId) {
    const mine = () => [...win.document.querySelectorAll(ANCHORS.worktree.css)].filter((node) => node.dataset.worktreeId === tree && node.getClientRects().length)
      .find((node) => !node.dataset.worktreeHostIdentity || node.dataset.worktreeHostIdentity.startsWith(`runtime:${hostId}|`));
    const list = win.document.querySelector(ANCHORS.worktrees.css);
    if (mine() || !list) return mine();
    const from = list.scrollTop;
    for (let top = 0; ; top += Math.max(80, list.clientHeight * 0.8)) {
      list.scrollTop = top;
      const row = await soon(mine, 120);
      if (row) return row;
      if (top + list.clientHeight >= list.scrollHeight) break;
    }
    list.scrollTop = from;
    return null;
  }

  return (bound) => {
    const chat = () => bound ?? chatNow();
    const click = (name, missing) => {
      const button = chat() && find(chat().root, name);
      if (!button) return missing;
      if (button.disabled) return no('现在点不了', 'Not available right now');
      button.click();
      return done;
    };
    return Object.freeze({
      send: guard(() => (chat() && find(chat().root, 'stop') ? no('它还在忙，这个键现在是停止', 'Still working: this button is Stop right now') : click('primary', no('找不到发送键', 'Send button not found')))),
      stop: guard(() => click('stop', no('现在没有在跑', 'Nothing is running'))),
      openModelMenu: guard(() => click('model', no('找不到模型菜单', 'Model menu not found'))),
      openUsage: guard(() => click('usage', no('这个对话还没有用量', 'No usage in this chat yet'))),
      focusInput: guard(() => {
        const editor = chat() && find(chat().root, 'editor');
        if (!editor) return no('找不到输入框', 'Input box not found');
        editor.focus();
        return done;
      }),
      /** 重新问一次 Orca：现在是哪个模型、哪档强度、有几档。问到的写进 options。 */
      refreshOptions: guard(async () => {
        const { feed } = chat() ?? {};
        if (!feed?.host) return no('这个对话问不到', 'Can’t ask about this chat');
        await feed.refreshOptions();
        return done;
      }),
      /** 选模型（key 为 'model'）或推理强度（'effort'）。 */
      choose: guard(async (key, value) => {
        if (!['model', 'effort'].includes(key)) return no('只能选 model 或 effort');
        const { sessionId, feed, store } = chat() ?? {};
        if (!sessionId || !feed?.host) return no('这个对话不支持直接选，请用 Orca 自己的菜单', 'Can’t switch here. Use Orca’s own menu');
        // Orca 收到不存在的模型名也会照存，要自己先核对。
        const options = store.get('options');
        const known = key === 'model' ? options?.models.map((item) => item.id) : options?.efforts.map((item) => item.value);
        if (!known?.includes(String(value))) return (key === 'model' ? no('没有这个模型', 'No such model') : no('这个模型没有这一档', 'This model has no such level'));
        const method = 'agentSession.setOption';
        const fields = { key, value: String(value) };
        const reply = await feed.host.call(method, {
          envelope: {
            sessionId,
            clientOperationId: `${Date.now()}-${win.crypto.randomUUID().replaceAll('-', '')}`,
            expectedRuntimeFence: feed.fence || null,
            payloadFingerprint: await fingerprint(win, method, sessionId, fields),
          },
          ...fields,
        });
        if (reply?.ok === false) return no(reply.refusal?.message ?? reply.refusal?.code ?? t('Orca 拒绝了', 'Orca refused'));
        // 强度答应了就算换好，马上写上；换模型要等 Orca 把新模型有几档一起报来。
        if (key === 'effort') feed.picked(fields.value);
        const fresh = feed.refreshOptions().catch(() => {});
        if (key === 'model') await fresh;
        return done;
      }),
      /**
       * 跳到另一个会话，伙伴点一下用。id 是会话号，终端里的 agent 是“标签:窗格”。
       * 主机的接口只管切工作区，切标签要在窗口里点；最后看一眼真的换过去了没有。
       */
      openChat: guard(async (id, hostId = 'local') => {
        const missing = no('那个对话的标签不在了', 'That chat’s tab is gone');
        const pane = id.includes(':') ? id.split(':')[0] : `structured-agent-session-${id}`;
        const tab = () => [...win.document.querySelectorAll(ANCHORS.tab.css)].find((node) => node.dataset.tabId === pane && node.getClientRects().length);
        if (!tab()) {
          // 多半刚取过数，知道它在哪个工作区；不知道再去问，远端问一句要零点几秒。
          let home = homeOf(id)?.tree;
          if (!home) {
            const { worktrees } = await orca.host(hostId).call('worktree.ps', { limit: 200 });
            home = worktrees?.find((tree) => tree.agents?.some((agent) => (agent.orcaSessionId ?? agent.paneKey) === id))?.worktreeId;
          }
          if (!home) return missing;
          if (hostId === 'local') await orca.local.call('worktree.activate', { worktree: `id:${home}`, navigation: 'host' });
          else {
            const row = await reveal(home, hostId);
            if (!row) return no('远端主机上的，侧栏里没找到它，看看是不是收起来了', 'It’s on a remote host and not in the sidebar. Its group may be collapsed');
            press(row);
          }
        }
        if (!await soon(tab, hostId === 'local' ? 4000 : 8000)) return missing; // 远端头一次打开，标签要从那边取来
        press(tab());
        const there = () => [...win.document.querySelectorAll(ANCHORS.scope.css)].some((node) => node.getClientRects().length && node.getAttribute('data-native-chat-composer-scope').endsWith(id));
        return id.includes(':') || await soon(there, 2000) ? done : missing;
      }),
    });
  };
}

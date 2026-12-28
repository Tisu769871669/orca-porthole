// 替后台在页面里取数：agent 状态和额度。只挑用得上的字段带走，
// 提示词、回复内容、邮箱、账号名、报错原文都留在原地。

const PROVIDERS = ['claude', 'codex', 'gemini', 'antigravity', 'opencodeGo', 'kimi', 'minimax', 'grok', 'cursor', 'copilot', 'zcode', 'muse', 'deepseek', 'mistralVibe'];
const WINDOWS = ['session', 'weekly', 'fableWeekly', 'monthly'];
// 远端主机隔多久问一次 agent。没变化时它只回一句，变了才发整份；没人看着时少问，省流量。
const GAP_MS = { watched: 4500, away: 15_000, hurry: 900 };
// 眼前这个对话刚换了时刻：远端要过一会儿才报得出来，这么久以内勤问几次
const HURRY_MS = 6500;
// 线路一卡，问一次没回话不等于人不在：这么久以内沿用刚才的
const HOLD_MS = 30_000;

export function agentRows(worktrees, host) {
  const rows = [];
  for (const tree of worktrees ?? []) {
    for (const agent of tree.agents ?? []) {
      rows.push({
        id: agent.orcaSessionId ?? agent.paneKey,
        session: Boolean(agent.orcaSessionId),
        host,
        agent: agent.agentType ?? null,
        state: agent.state,
        outcome: agent.interrupted ? 'interruption' : agent.mainAgent?.outcome ?? null,
        since: agent.stateStartedAt ?? null,
        title: agent.taskTitle ?? agent.conversationName ?? agent.displayName ?? tree.displayName ?? '',
      });
    }
  }
  return rows;
}

/** 分账用的代号：同一个号总是同一个，但看不出是谁。它只交给后台，不进部件看得到的状态。 */
export function accountTag(entry) {
  const meta = entry.usageMetadata ?? {};
  const text = meta.authProvenance ?? meta.readingAccount?.accountId ?? meta.account?.id ?? '';
  if (!text) return '';
  let [a, b] = [0x811c9dc5, 0x1000193];
  for (const char of text) {
    a = Math.imul(a ^ char.codePointAt(0), 0x01000193);
    b = Math.imul(b + char.codePointAt(0), 0x85ebca6b) ^ (b >>> 13);
  }
  return [a, b].map((x) => (x >>> 0).toString(36)).join('');
}

export function quotaRows(limits, host) {
  const rows = [];
  for (const key of PROVIDERS) {
    const entry = limits?.[key];
    if (!entry) continue;
    const pick = (name, slot) => ({ name, used: slot.usedPercent, minutes: slot.windowMinutes, resetsAt: slot.resetsAt ?? null });
    const windows = WINDOWS.filter((name) => entry[name]).map((name) => pick(name, entry[name]));
    for (const bucket of (entry.buckets ?? []).slice(0, 24)) windows.push({ ...pick(bucket.name, bucket), group: bucket.group ?? null });
    // 按量付费的那几家没有窗口，只有余额。
    const money = (entry.prepaidBalance?.entries ?? []).slice(0, 4).map(({ currencyCode, total }) => ({ currency: currencyCode, amount: total }));
    if (windows.length || money.length) {
      rows.push({ balance: money.length ? money : null, provider: entry.provider ?? key, host, account: accountTag(entry), source: entry.usageMetadata?.source ?? null, status: entry.status, readAt: entry.updatedAt, windows });
    }
  }
  return rows;
}

export function createCollector({ win, orca }) {
  const trees = new Map(); // host → { snapshotId, rows, at }
  const homes = new Map(); // 会话号 → { host, tree }，它在哪个工作区
  let hurryUntil = -Infinity;

  async function agentsOf(host) {
    const held = trees.get(host.id);
    const now = win.performance.now();
    const gap = now < hurryUntil ? GAP_MS.hurry : win.document.hasFocus() ? GAP_MS.watched : GAP_MS.away;
    if (host.id !== 'local' && held && now - held.at < gap) return held.rows;
    // 带上次的快照号去问，没变化时 Orca 只回一句“没变”。
    const reply = await host.call('worktree.ps', { limit: 200, afterSnapshotId: held?.snapshotId ?? null }).catch((error) => {
      if (held && now - held.at < HOLD_MS) return null;
      throw error;
    });
    if (!reply) return held.rows;
    const rows = reply.worktrees ? agentRows(reply.worktrees, host.id) : held?.rows ?? [];
    trees.set(host.id, { snapshotId: reply.snapshotId ?? null, rows, at: win.performance.now() });
    if (reply.worktrees) {
      for (const [id, home] of homes) if (home.host === host.id) homes.delete(id);
      for (const tree of reply.worktrees) for (const agent of tree.agents ?? []) homes.set(agent.orcaSessionId ?? agent.paneKey, { host: host.id, tree: tree.worktreeId });
    }
    return rows;
  }

  const limitsOf = async (host) => (host.id === 'local' ? orca.rateLimits() : (await host.call('accounts.list', {})).rateLimits);

  /** @returns {{ agents?: 行[]|null, quota?: 行[]|null }} null 表示这次没读到，不等于没有 */
  const collect = async ({ agents = false, quota = false }) => {
    const hosts = await orca.hosts();
    for (const id of [...trees.keys()]) if (!hosts.some((host) => host.id === id)) trees.delete(id);
    const gather = async (read) => {
      const results = await Promise.allSettled(hosts.map(read));
      return results.some((item) => item.status === 'fulfilled') ? results.flatMap((item) => item.value ?? []) : null;
    };
    return {
      ...(agents ? { agents: await gather(agentsOf) } : {}),
      ...(quota ? { quota: await gather(async (host) => quotaRows(await limitsOf(host), host.id)) } : {}),
    };
  };
  return {
    collect,
    /** 眼前的对话刚开工、刚做完：接下来几秒勤问一点，伙伴才跟得上。 */
    hurry() { hurryUntil = win.performance.now() + HURRY_MS; },
    /** 上次取数时看到这个会话在哪个工作区，没见过是 null。 */
    homeOf: (id) => homes.get(id) ?? null,
  };
}

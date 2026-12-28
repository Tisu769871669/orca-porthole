// 认 Orca 界面靠的全部锚点，只写在这一处。Orca 升级后先跑自检，坏了就改这里。
// use 说它管什么；miss 说它不在时会怎样，自检会原样念出来。

export const ANCHORS = {
  root: {
    css: '[data-native-chat-root]',
    use: '认出一个对话', miss: '输入框旁边的部件全都不出现，Orca 保持原样',
  },
  working: {
    attr: 'data-native-chat-working', in: 'root',
    use: '知道它在不在忙', miss: '只能靠会话流判断在不在忙；终端对话会一直显示空闲',
  },
  scope: {
    css: '[data-native-chat-composer-scope]', in: 'root',
    use: '认出是哪个会话', miss: '拿不到会话号：分不出思考和出字，上下文只剩百分比，速率、缓存、模型都没有',
  },
  card: {
    css: '.native-chat-composer-card', in: 'root',
    use: '输入框的位置', miss: '输入框旁边的部件不出现',
  },
  notices: {
    css: '[data-composer-field] ul:has(> [data-notice-kind])', in: 'root', when: 'notices',
    use: '输入框头上那条提示（正在重新连接这些），画要让到它上面', miss: '有提示时，我们的数字和发送键会压在它上面',
  },
  primary: {
    css: '[data-composer-field] [class~="group/toolbar"] > :last-child > :last-child button', in: 'root',
    use: '发送键 / 停止键的位置和状态', miss: '发送键保持 Orca 原样，部件分不出能不能发',
  },
  sendSpot: {
    css: '[data-composer-field] [class~="group/toolbar"] > :last-child > :last-child', in: 'root',
    use: '发送键原来的位置，挪走以后要收掉', miss: '发送键不挪，留在 Orca 原来的地方',
  },
  tools: {
    css: '[data-composer-field] [class~="group/toolbar"]', in: 'root',
    use: '工具栏里空着的那一段，读数条放在那', miss: '读数条不出现，Orca 自己的模型按钮和用量圈照旧',
  },
  agent: {
    css: '[data-composer-control="model"] [data-agent-icon]', in: 'root',
    use: '认出这个对话是哪家的 agent', miss: '分不出是不是 Claude；模型旁边不写剩多少额度',
  },
  stop: {
    css: '[data-native-chat-critical-action="stop"]', in: 'root', when: 'working',
    use: '发送键现在是不是停止键', miss: '停止键上的样子不会变，点击照常',
  },
  activity: {
    css: '[data-native-chat-turn-activity]', in: 'root', when: 'working',
    use: '刚发出去、它还没接到时，也知道在忙', miss: '刚发出去那一小会儿可能闪一下空闲',
  },
  approval: {
    css: '[data-native-chat-approval-card]', in: 'root', when: 'approval',
    use: '等你批准', miss: '等批准时只能靠会话流知道；部件没有卡片可以跟',
  },
  question: {
    css: '[data-native-chat-question-card]', in: 'root', when: 'question',
    use: '等你回答', miss: '同上',
  },
  usage: {
    css: '[data-native-chat-context-usage]', in: 'root', when: 'usage',
    use: '上下文百分比，和点开 Orca 自己的用量卡片', miss: '百分比改从会话流拿；点不开用量卡片',
  },
  model: {
    css: '[data-composer-control="model"] button', in: 'root',
    use: '打开 Orca 自己的模型菜单', miss: '不能替你点开原来的菜单；用接口选模型不受影响',
  },
  status: {
    css: '[data-orca-status-bar]', in: 'page',
    use: '标签右边没有空位时，入口放到最下面这条', miss: '标签右边放不下时，入口会跑到顶栏别的空处',
  },
  tabs: {
    css: '[data-tab-strip-scroller]', in: 'page',
    use: '标签排到哪为止，入口放在它右边', miss: '标签多得要滚时，入口会以为右边也被占着，早早让到状态栏去',
  },
  dock: {
    css: '[data-native-chat-dock]', in: 'root',
    use: '请正文区让出伙伴站的地方', miss: '伙伴会压住最后几行正文',
  },
  transcript: {
    css: '[data-native-chat-dock-transcript] [class~="bg-chat-pane"]', in: 'root', when: 'messages',
    use: '去掉正文区的底色，画才透得出来', miss: '海面、山只在输入框周围看得见，上面是 Orca 的底色',
  },
  frame: {
    css: '[data-shell-card]', in: 'page',
    use: '让画铺满整个窗口：去掉窗口外框的底色', miss: '海、山只铺在对话区里，侧栏是 Orca 自己的颜色',
  },
  sidebar: {
    css: '[data-app-left-column]', in: 'page',
    use: '让画从侧栏底下穿过去', miss: '侧栏是 Orca 自己的颜色，和画之间看得出接缝',
  },
  tab: {
    css: '[data-tab-id]', in: 'page',
    use: '点伙伴时切到那个对话的标签', miss: '点伙伴跳不过去，在侧栏里点照常',
  },
  worktrees: {
    css: '[data-worktree-sidebar]', in: 'page', when: 'sidebar',
    use: '点远端主机上的伙伴时，在侧栏里滚着找它的工作区', miss: '那一行没露在侧栏里时，点伙伴跳不过去',
  },
  worktree: {
    css: '[role=option][data-worktree-id]', in: 'page', when: 'sidebar',
    use: '点远端主机上的伙伴时，替你点它的工作区', miss: '远端主机上的伙伴点了跳不过去，在侧栏里点照常',
  },
  editor: {
    css: '[data-native-chat-prompt-editor], [data-composer-field] [contenteditable="true"]', in: 'root',
    use: '把光标放回输入框', miss: '用完部件后要自己点一下输入框',
  },
  shell: {
    css: '[data-workspace-shell-content]', in: 'page',
    use: '内容区外面那圈细线，画铺满窗口时要藏', miss: '画铺满窗口时，会看到一圈细线',
  },
  // 正轮到吸顶的那个分组名。没滚动时也挂着 sticky，真吸住没有要用 scroll-state 看。
  group: {
    css: '[data-app-left-column] [data-worktree-sticky-header][class~="sticky"]', in: 'page', when: 'groups',
    use: '侧栏里吸在顶上的分组名，画铺满窗口时要挡住底下滚过去的行', miss: '侧栏滚动时，分组名会和底下的行叠在一起',
  },
  // 设成自动收起时，class 里会有 translate-x，躲着的时候是 -translate-x。
  rail: {
    css: 'nav[class~="group/rail"]', in: 'page',
    use: '最左边那条图标栏，画铺满窗口时要去掉它漏进来的影子', miss: '图标栏自动收起时，窗口最左边会有一条灰影',
  },
};

// 整个窗口从外到里那几层大底色。去掉它们，垫在最底下的画才透得出来。
export const WINDOW_BACKS = [
  '[data-shell-card]', '[data-app-left-column] [class~="titlebar-left"]', '[data-app-left-column] [class~="bg-worktree-sidebar"]',
  '[data-workspace-shell-content]', '[class~="tab-group-canvas"]', '[data-tab-group-strip-id]', '[data-native-chat-root]',
  '[data-right-sidebar-panel-card]', '[data-orca-status-bar]',
];

// 页面里 Orca 自己的接口。没有公开约定，但界面、命令行和手机端都走同一套方法。
export const INTERFACES = {
  call: { path: 'runtime.call', use: '选模型和强度、agent 状态', miss: '选不了模型；agent 状态改用 orca 命令行读' },
  subscribe: { path: 'runtime.subscribe', use: '会话流：思考、出字、上下文、速率、缓存', miss: '时刻只剩忙和闲，读数只剩上下文百分比' },
  rateLimits: { path: 'rateLimits.get', use: '本机账号的额度', miss: '本机额度显示读不到' },
  hosts: { path: 'runtimeEnvironments.getStatusSnapshots', use: '连着哪些远端主机', miss: '远端会话的读数和 agent 都没有' },
  remoteCall: { path: 'runtimeEnvironments.call', use: '远端主机的额度、agent、选模型', miss: '同上' },
  remoteSubscribe: { path: 'runtimeEnvironments.subscribe', use: '远端会话流', miss: '远端会话只剩忙和闲' },
  hostChanges: { path: 'runtimeEnvironments.onStatusChanged', use: '远端主机一连上就接回来', miss: '断线以后要多等一会儿才接回来，最多半分钟' },
};

export const find = (root, name) => root.querySelector(ANCHORS[name].css);

export function lookup(api, path) {
  return path.split('.').reduce((value, key) => value?.[key], api);
}

const visible = (element) => element.getClientRects().length > 0;

/** 逐个锚点看一遍。ok 为 null 表示现在这个画面里不该有它，没法判断。 */
export function checkAnchors(win, chats) {
  const rows = [];
  const roots = [...win.document.querySelectorAll(ANCHORS.root.css)].filter(visible);
  for (const [id, anchor] of Object.entries(ANCHORS)) {
    let ok = null;
    let note = '';
    if (id === 'root') {
      ok = roots.length > 0 ? true : null;
      if (ok === null) note = '现在没有打开对话，打开一个再查';
    } else if (roots.length) {
      const seen = anchor.in === 'page' ? [...win.document.querySelectorAll(anchor.css)] : roots.filter((root) => (anchor.attr ? root.hasAttribute(anchor.attr) : root.querySelector(anchor.css)));
      if (seen.length) ok = true;
      else if (anchor.when) note = '只在特定时候出现，现在这一刻没有是正常的';
      else if (roots.every((root) => find(root, 'approval') || find(root, 'question'))) note = '正在等你批准，输入框被换掉了';
      else ok = false;
    } else note = '要先打开一个对话';
    rows.push({ id, kind: '界面', use: anchor.use, ok, note, miss: anchor.miss });
  }
  for (const [id, entry] of Object.entries(INTERFACES)) {
    const ok = typeof lookup(win.api, entry.path) === 'function';
    rows.push({ id, kind: '接口', use: entry.use, ok, note: `window.api.${entry.path}`, miss: entry.miss });
  }
  // 接上要一会儿，远端主机要一两秒。pending 是“还在接”，命令行会等它；等到头还这样才算对不上。
  const lines = chats.filter((chat) => chat.sessionId).map((chat) => chat.feed?.progress() ?? { link: 'opening', remote: null, step: '还没开始接', why: '', ms: 0 });
  const waiting = lines.filter((line) => line.link !== 'live');
  rows.push({
    id: 'stream', kind: '接口', use: '会话流真的在来数据',
    ok: lines.length ? !waiting.length : null, pending: waiting.some((line) => line.link !== 'none'),
    note: !lines.length ? '要先打开一个原生对话' : waiting.length ? `还没接上，卡在：${waiting.map(({ remote, step, why }) => [remote ? '远端主机' : remote === false ? '本机' : '', step, why].filter(Boolean).join('，')).join('；')}` : lines.map(({ remote, ms }) => `${remote ? '远端主机' : '本机'}，${seconds(ms)}接上`).join('；'),
    miss: INTERFACES.subscribe.miss,
  });
  return rows;
}

const seconds = (ms) => (ms < 1000 ? `${ms} 毫秒` : `${(ms / 1000).toFixed(1)} 秒`);

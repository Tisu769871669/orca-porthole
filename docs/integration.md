# 接入方式：哪些走官方接口，哪些注入

依据是 [Orca 1.4.322 的源码和文档](https://github.com/stablyai/orca/tree/v1.4.322)。下面的路径都相对那个仓库的根目录，`聊天/` 代表 `src/renderer/src/components/native-chat/`。

## 结论

Orca 的插件能换颜色、能加右侧栏面板、能在后台读一部分 agent 状态，但**碰不到对话区和输入框**。晨线、发送星、水位这些都得注入。

- **能走官方的：Orca 自己的颜色和终端配色。** 这部分不注入，做成官方插件主题。
- **必须注入的：** 输入框、发送键、对话区里的一切，以及选模型和推理强度的界面。
- **数据：** 会话状态、模型、额度、agent 状态，都用 Orca 页面里现成的 `window.api`。它不是公开约定，但 Orca 的界面、命令行和手机端走的是同一套方法。

## 逐项

| 要做的事 | 走哪条路 | 为什么 |
| :-- | :-- | :-- |
| 改 Orca 的颜色、终端配色 | **官方** | 插件主题能设全部公开的颜色变量；还有接口能让后台直接换 |
| 加面板 | **官方能做，但我们不用** | 只能放在右侧栏，关在隔离的框里，碰不到对话 |
| 在输入框上画东西 | **注入** | 官方没有任何入口 |
| 换发送键的样子 | **注入** | 同上 |
| 读会话状态（思考、出字、等批准……） | **注入，用页面里的接口** | 官方事件只有忙、等、完，没有“在出字”，也没有上下文用量 |
| 选模型、推理强度 | **注入，用页面里的接口** | 官方接口里没有选模型 |
| 读 agent 状态 | **注入，用页面里的接口**，命令行备用 | 官方也能读，但要单独装一个完全信任的插件 |
| 读额度 | **注入，用页面里的接口** | 官方没有 |

### 改颜色：官方

- 插件主题能设的变量全列在 `docs/reference/plugin-theme-tokens.md:5`，有对话、侧栏、标签、终端等几十个；不在表里的不许设（`docs/reference/plugin-themes.md:28`）。
- 主题只能是颜色，外加一张背景图或一段无声循环视频（`plugin-themes.md:123`）。输入框和菜单始终不透明（`plugin-themes.md:158`），所以背景图透不到输入框底下，“海平线贯穿输入框”靠主题做不出来。
- `appearance.apply`（`docs/reference/plugin-host-api.md:35`）能让插件的后台一次换掉应用和终端两套颜色，1.4.251 起有。换皮肤时顺带换 Orca 主题，用的就是它。
- **做到哪：** 换皮肤时一起换，代码在 `src/daemon/look.mjs`。真 Orca 里试过，从点到变约半秒。
- **插件要人点头。** `appearance.apply` 只有会跑代码的插件（`trusted-worker`）能调，Orca 规定装之前得有人看过权限。所以它是单独一条命令 `theme on`，把 Orca 列的权限念出来再问，不在 `install` 里悄悄装。插件只有几行，只要 `appearance:write` 一样权限。
- **它顺带改的比名字说的多**（`src/main/plugins/appearance/plugin-appearance-colors.ts`）：会把“跟随系统”改成固定深浅，会清掉用户自己调过的终端颜色。所以动手前先把 11 项设置记进自己的文件；前一项换完马上改回去，后一项还原时一起还。
- **还原的坑：** 从页面写 `window.api.settings.set`，值会存进去，但 Orca 不通知写的那个窗口（`src/main/ipc/settings/settings.ts:86`），画面停在旧颜色上，直到刷新。主机上的 `settings.update` 不收主题这几项。所以还原走 Orca 界面自己的状态仓（`updateSettingsOrThrow`），和用户在设置里点一下是同一条路。它没有公开约定；找不到时退回直接写，日志里说明要刷新才看得出。`check` 会查它还在不在。

### 海铺满整个窗口：主题做不到，注入能做到

- **主题不行：** 颜色不收 `transparent`（`docs/reference/plugin-themes.md:30`），和文字成对的底色必须不透明（同文件 `:40`），侧栏、编辑器和页面一律不透明（`:155`）。背景图只在终端和对话后面透出来，也不能由 `appearance.apply` 带。
- **注入可以，做好了：** 整个窗口的底色只有十来层，都有属性认得出（`anchors.js` 的 `WINDOW_BACKS`）。去掉它们，再在页面最底下垫一个挂载位 `backdrop`。真 Orca 里一片会动的海从侧栏、右边栏、状态栏底下连着穿过去，看不出断口；换皮肤、关总开关后底色照样还原。
- **代价：** 靠的是 Orca 的几个类名，升级后可能要改；哪一层认不出，那一层就保持 Orca 的颜色，会看得出一块。侧栏里吸在顶上的分组名没了底色，真吸住时才糊一层、边上渐隐，底下的行滚过去时不会叠字；没吸住时后面什么都没有。

### 加面板：官方能做，不用

面板只能进右侧栏（`docs/reference/plugin-manifest.md:62`），跑在独立的 `<webview>` 里，不许联网（`docs/reference/plugin-isolated-frames.md:14`）。左侧栏卡片还在计划中，而且“绝不是任意的插件界面”（`docs/reference/plugin-authoring.md:792`、`:797`）。设置面板、额度面板要贴着输入框弹出来，放不进去。

### 输入框和发送键：注入

官方清单里没有任何跟输入框有关的扩展点（`plugin-manifest.md` 全文），能调用的内置动作也只有切侧栏、换工作区这些（`plugin-host-api.md:44`）。注入时靠这些锚点，都是源码里写明的属性：

| 认什么 | 在哪 |
| :-- | :-- |
| `data-native-chat-root`、`data-native-chat-working` | `聊天/NativeChatSurface.tsx:50`、`:51` |
| `data-composer-field`、`.native-chat-composer-card` | `聊天/composer/editor/NativeChatComposerField.tsx:230`、`:274` |
| 发送键变停止键 `data-native-chat-critical-action` | `聊天/composer/controls/NativeChatComposerActions.tsx:199` |
| 哪个会话 `data-native-chat-composer-scope="agent-session:<会话号>"` | `聊天/composer/NativeChatComposerPane.tsx:381`，前缀在 `聊天/drafts/native-chat-draft-scope.ts:1` |
| 等批准、等回答的卡片 | `聊天/prompts/NativeChatApprovalCard.tsx:178`、`聊天/prompts/NativeChatQuestionCard.tsx:288` |
| 刚发出去那一行“正在发送给…” | `聊天/messages/reasoning/NativeChatTurnActivityLine.tsx:245` |
| 上下文百分比 | `聊天/usage/NativeChatContextUsageRing.tsx:190` |

**两个坑，都绕开了：**

1. Orca 用 `MutationObserver` 盯着工具栏里的一切变动来重排按钮（`聊天/composer/controls/NativeChatComposerToolbar.tsx:154`）。所以我们不往工具栏和输入框里塞东西，只在对话区最外层挂自己的盒子，用绝对定位对齐过去。
2. 想把画铺在文字下面，直接给负的层级会掉到 Orca 的底色后头，什么都看不见。要给对话区加一条 `isolation: isolate`。在真 Orca 里试过，有效。

### 会话状态：页面里的接口

- 预加载脚本把 `window.api` 放进页面（`src/preload/index.ts:236`），`runtime.call` 和 `runtime.subscribe` 在 `src/preload/api/runtime/runtime-bridge.ts:25`、`:30`。
- 订阅 `agentSession.subscribe` 能拿到这一轮的开始和结局、逐段的新文字、上下文用量。**我们再订阅一次不会顶掉 Orca 自己那条**：每次订阅都是新编号（`runtime-bridge.ts:34`），主机端再按编号分开（`src/main/runtime/rpc/methods/structured-sessions/subscriptions/structured-agent-session-subscription-id.ts:7`）。真 Orca 里两条同时跑过，对话正常。
- 只听增量：先问写到哪了，从那里接着听，不把整段历史重拉一遍。文字数完就丢，不留。

### 远端主机上的对话

依据是桌面版 1.4.323 和服务端 1.4.315 的源码，并用这两版配对、隔着来回 0.28 秒的慢线实际跑过。

- **问一句是一个来回，订阅要五个。** `agentSession.options`、`history` 走已经连着的那条共用连接。`agentSession.subscribe` 不行：哪些订阅能共用，Orca 是按方法名写死的（`src/main/ipc/runtime-environments/requests/runtime-environment-support-routing.ts` 的 `shouldRouteSubscriptionBySupport`），它不在里面，所以每条流单开一条连接（`src/shared/remote-runtime/requests/remote-runtime-subscription-dial.ts`）：接通、升级、握手、认人四个来回，第一条数据是第五个。**这几步我们省不掉。**
- **能省的是排队和重接。** 几台主机一起问，`options` 和 `history` 一起问，读数一个来回就有。最近看过的四个对话切走以后接着听，切回来不用重接（`src/page/adapter/feeds.js`）。
- **头一次打开，订阅还是排在 `history` 后面一个来回。** 不带位置也能订，但服务端会先把最近十轮整个发来，最多 1 MB（`agent-session-history-page-bounds.ts` 的 `INITIAL_HISTORY_PAGE_CONTENT_BUDGET_BYTES`），慢线上反而更慢。
- **上次听到哪，一分钟内直接接着听；** 再久就先问一句。落下超过 200 条时，服务端也会改发那一大段。
- **agent 状态：** 看着窗口时远端也五秒问一次（没变化只回一句），眼前的对话刚换时刻时一秒一次；一次没回话先沿用，半分钟都没有才算不在。
- **断线：** `runtimeEnvironments.onStatusChanged` 一说主机断了，就把读数标成断线前的；一说连上了就马上去接，不等自己的重试。没有这个接口的版本退回定时重试。
- **没有接口能切到远端的工作区。** `worktree.activate` 发给远端时，要么什么都不做，要么把手机和别的电脑一起带走。所以点远端的伙伴，是替人点侧栏里那一行；侧栏只画看得见的几行，不在就滚着找。

官方的 `agent.status.changed`（`plugin-host-api.md:402`）只有 `working / blocked / waiting / done` 四种，分不出思考和出字。

### 选模型和推理强度：页面里的接口

`agentSession.options` 给出模型表、当前选择和有几档强度（`src/main/runtime/rpc/methods/structured-sessions/catalog/structured-agent-session-options-read.ts:118`），`agentSession.setOption` 负责改（`…/conversation/structured-agent-session-prompt-response.ts:56`）。真 Orca 里选过，Orca 自己的按钮也跟着变。反过来，在 Orca 自己的菜单里换，会话流不会说，要盯着那个按钮上的字，变了就重读。还没说第一句的对话里模型表是空的，这时和 Orca 的菜单一样改问 `agentSession.modelCatalog`。模型那一条带着 `effortsKnown: false` 时，档位空着是 Orca 还不知道，不是没有；当前是哪档看 `current.effort`，和档位表无关。

**坑：** Orca 收到不存在的模型名也会照存，所以动作里先对着模型表核一遍。

### agent 状态：页面里的接口，命令行备用

页面里调 `worktree.ps`，和 `orca worktree ps --json` 是同一个方法（`src/main/runtime/rpc/methods/workspaces/worktree-catalog-methods.ts:104`），但不用每次起一个进程：命令行一次要 1.4 到 2.5 秒，其中约 0.6 秒是处理器时间。带上上次的快照号去问，没变化时只回一句“没变”。

官方的 `agents.list`（`plugin-host-api.md:31`）只列当前工作区的，要每个工作区问一遍。

### 额度：页面里的接口，但要自己记账

本机用 `window.api.rateLimits.get()`，远端主机用 `accounts.list`。用户自己配的接口不说是哪台主机上的号，拿每周那个窗口的重置时间去对：对得上的算那台主机的，说不准的不并（`src/daemon/quota.mjs` 的 `createAccounts`）。几台主机、网关各读一份同一个号的，面板里并成一页（`src/daemon/pages.mjs`）。Orca 报的 `authProvenance` 不能拿来认号，大多写着 `system`，各台主机都一样。里面有邮箱、账号名、报错原文，取数时只挑走百分比、重置时间和来源，其他都不带。

**坑：** 来源是 `live-session` 时，Orca 每次只更新会话刚报的那个窗口，另一个沿用旧值，整份的时间却刷成最新（`src/main/rate-limits/service/service-live-usage.ts:133` 和 `:233`）。照整份的时间比新旧就会出错，所以我们按窗口各记各的。反过来，只要混进一个会话报的窗口，来源就会改标成 `live-session`（`service-live-merge.ts:87`、`:110`），所以来源不是它的读数，可以放心当作直接实测。规则写在 `src/daemon/quota.mjs` 开头。

## 怎么进到页面里

给 Orca 加 `--remote-debugging-port=0` 启动，它会把随机端口写进用户目录的 `DevToolsActivePort`；后台连上去，只认 `out/renderer/` 下的 `index.html`、`space.html`、`popout.html`。脚本登记成“新文档一打开就执行”，刷新窗口后自动重新挂上。不改 Orca 的任何文件。

**这个端口没有密码：** 开着的时候，本机上别的程序也能连进来控制 Orca。它只听本机（127.0.0.1），端口每次随机。

## 没验证的

| 事 | 为什么没验 |
| :-- | :-- |
| macOS | 能连、能注入的写法是一样的，没跑过；开机启动没做 |
| 远端主机：真的网络 | 慢线是一个小转发演的，只有延迟，没有丢包和限速。断线试了两种：连接被掐断，马上知道；连接还在、一个字都过不去，Orca 自己要半分钟才发现，这之前我们和它一样不知道，读数照旧写着 |
| 远端主机上的额度 | 隔离的服务端没有登账号，报不出额度；“同一个号并成一页”有单元测试，未验证真实账号在重置前后的行为 |
| 远端的伙伴在收起来的分组里 | 侧栏里找不到那一行，会说一声，不会替人展开 |
| 真的 Claude、Codex 会话 | 用的是说同一套协议的假 agent，思考、出字、批准、出错、用量都是它演的 |
| 真的缓存命中率 | 假 agent 走的那条路 Orca 不转缓存数字，只有单元测试 |
| 终端里的对话（不是原生聊天） | 只能分出忙和闲，没有会话流；没在真 Orca 里试 |

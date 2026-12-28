# 部件清单

这是“意思”和“画法”两边共用的约定：写 `src/parts/` 的人保证给出这些字段，画皮肤的人只用这些字段。

各字段由 `src/parts/` 定义。如何接收数据、挂载和更新，见[部件怎么写](writing-parts.md)。

皮肤目录名：`qiming` 启明、`ziwu` 子午、`yuanshan` 远山。

## 总览

| 部件 | 是什么 | 范围、挂在哪 |
| :-- | :-- | :-- |
| `scene` | 海、板、山，连同时刻和上下文 | chat，`under` |
| `send` | 发送键的样子 | chat，`send` |
| `gauges` | 读数条：额度、速率、缓存、上下文、模型、强度 | chat，`tools`（工具栏里空着的那一段） |
| `models` | 选模型 | chat，`pane` |
| `effort` | 推理强度 | chat，`pane` |
| `quota` | 额度面板 | chat，`pane` |
| `buddies` | 伙伴 | chat，`pane` 或 `above` |
| `settings` | 顶栏的入口和设置面板 | window，`window`，`always` |

朴素画法在 `test/bench/skins/plain/draw/`，每个字段都用到了，可以照着写。`settings` 的在 `src/parts/plain/settings.js`，皮肤没画它时自动用这份。

## 四个面板都一样的

`models` `effort` `quota` `settings` 是面板。整个窗口同一时间只开一个；点外面、按 Esc 关，关掉后焦点回到输入框。这些都管好了，画法只要做到：

| 要做的 | 为什么 |
| :-- | :-- |
| 每个能选的元素写 `data-pick="编号"`，编号就是 `pick` 要的那个；选不了的加 `disabled` | 键盘按它们在屏幕上的位置走，上下左右都对，不用自己管按键。画在画布上的也要叠一个透明的按钮 |
| `view.aim` 是键盘停在哪个编号上，画出来 | 回车选的就是它。鼠标划过不用改它 |
| 打字的框写 `data-focus`，一打开光标就在里面 | 没有打字框就不写 |
| `view.open` 是 `false` 时收起来，慢慢淡出也行 | 关着的面板不重算，字段停在关上那一刻，内容不会突然空掉 |

都有的动作：`pick(编号)`、`aim(编号)`、`close()`。都有的字段：`words`，写好的界面文字（跟着语言换），皮肤里不要自己写字。

## 字段

**`scene`**

| 字段 | 内容 |
| :-- | :-- |
| `now` | `idle` `think` `write` `wait` `done` `fail` |
| `ask` | 等的是 `approval` 还是 `question`，不在等是 `null` |
| `button` | `off` 不能发、`send` 能发、`stop` 停止键、`none` |
| `level` | 上下文用了百分之几，读不到是 `null` |
| `full` | 超过 75% |
| `flow` | 出字快慢，0 到 1，按 0.05 一格变；刚开口还没量到时是 0.5；不在出字是 `null` |

**`send`：** `button`、`now`、`ask`，同上。等批准时没有发送键，这个部件会撤掉。

**`gauges`**

| 字段 | 内容 |
| :-- | :-- |
| `show` | 用户在设置里勾了哪些：`quota` `level` `speed` `cache` |
| `quota` | `[{ name: '五小时', left, low, stale }]`，短的在前，最多两个；读不到、对不上这个模型都是空数组 |
| `level`、`full`、`cache` | 数字，读不到是 `null` |
| `speed` | 正在出字时每秒多少 token。**只在出字时有**，写完、停笔超过一秒多（在想、在查东西）都是 `null`，这时整项不画。平均值不在这里，在额度面板的 `session.speed`。它一轮里会来去几次，别让旁边的读数跟着跳 |
| `model` | `{ name, vendor }`，一直有；还没选过模型时是 agent 的名字 |
| `effort` | `{ label }`，现在是哪档，按界面语言显示，Orca 按钮可能用英文缩写；还不知道一共几档时也有。`label` 可能是空的：有几档知道，现在是哪档 Orca 说不出（多半是刚按停），这时只写“推理”，按钮留着能点。这个模型没有强度可调、什么都不知道时是 `null` |
| `open` | 开着哪个面板：`models` `effort` `quota` 或 `null` |
| `words` | `left` `level` `speed` `cache` `effort` `models` `quota` |
| 动作 | `toggle(面板名)` |

要配 `ctx.hide('model-button', 'usage-ring')`，把 Orca 自己的模型按钮和用量圈的位置腾出来。装不下时用 `ctx.fit(那一行)` 收起次要的：每个东西写 `data-rank`，大的先收，`0` 或不写的永远留着。

**`models`**

| 字段 | 内容 |
| :-- | :-- |
| `open`、`query`、`aim` | 开没开、搜的字、键盘停在哪 |
| `groups` | `[{ vendor, models: [{ id, name, hint, left, low, on, match }] }]`。`hint` 只用 Orca 给的说明，没有就是 `null`；`left` 对不上是 `null`；`match` 为 `false` 是没搜到，变淡并 `disabled` |
| `busy`、`error` | 正在换成哪个 id、没换成的原因，平时都是 `null` |
| `words` | `title` `search` `none` `left` |
| 动作 | `search(文字)`、`pick(id)` |

`vendor` 是固定的这几个字，可以拿来认标志：`Claude` `OpenAI` `Google` `xAI` `Moonshot` `Zhipu` `DeepSeek` `Qwen` `MiniMax` `Mistral` `Meta`，别的是 agent 的名字。

**`effort`：** `open`、`stops: [{ value, label }]`、`at`（第几档，不知道是 `null`）、`model`、`aim`、`busy`、`error`、`words`（`title` `low` `high` `none`）。动作 `pick(value)`。有几档画几档，可能是空的；空的时候把 `words.none` 写出来，它自己会分清三种情况：真没有强度（“这个模型没有强度可调”）、Orca 还不知道有几档（“再说一句话，就知道有几档了”）、正在问（“正在问有几档…”，一闪就过）。还不知道时，每次打开面板都会重新问一次 Orca，画法不用管。

**`quota`**

| 字段 | 内容 |
| :-- | :-- |
| `open`、`aim` | |
| `tabs` | `[{ id, name, brand, tail, on }]`，一个号一页，默认停在这个对话用的那家，顺序不随对话变。`brand` 是哪家，拿来认图标；`tail` 是“远端”“网关”这些，只有两页同名才有，平时是 `null`；`name` 是两样写在一起 |
| `rings` | 最多两个 `[{ group, name, left, low, resets, at, exact }]`，第一个外圈（每周）、第二个里圈（五小时）。`resets`、`at` 是写好的文字，可能是 `null`；`left` 为 `null` 是刚重置、还没有新读数 |
| `rest` | 圈放不下的窗口，写成字，格式和 `rings` 一样。例如 Fable 每周。和圈上用量、时长、重置时间都一样的不在里面。`group` 是组名（“Claude 和 GPT”），几个窗口合用一池的才有，写一次就够 |
| `balance` | 只有余额的渠道：`{ text, at }`，这时 `rings` 是空的；平时是 `null` |
| `session` | `{ speed, cache, used, size, toCompact }`，后三个是 token 数，读不到是 `null`。`speed` 出字时是现在的，停下来是平均值，一直看得见 |
| `note` | 一家都没有时的一句话，平时是 `null` |
| `words` | `title` `left` `refresh` `session` `speed` `cache` `used` `toCompact` `balance` |
| 动作 | `tab(id)`、`refresh()`。方向键走到哪页就翻到哪页，不用回车：没选中的页签可以只画图标 |

**`buddies`**

| 字段 | 内容 |
| :-- | :-- |
| `list` | 最多 4 只：`[{ id, state, self, kind, title, say }]`，自己那只在最前。站的位置按 `id` 记，别按第几个，顺序会变 |
| `state` | `idle` 待机、`busy` 忙、`waiting` 等你、`done` 做完、`leave` 离开。失败的不庆祝，直接 `leave` |
| `self` | 是不是正在看的这个对话 |
| `kind` | `claude` 或 `other`，看这个 agent 是哪家的 |
| `title`、`say` | 对话的名字、现在在做什么（“在想”“等你批准”） |
| `more` | 没露面的还有几个 |
| `level` | 同 `scene`，启明的海面高低要用 |
| 动作 | `visit(id)`：点一下，去那个对话；点自己那只是回到输入框 |

伙伴站在输入框上沿，要用 `ctx.headroom(像素)` 请正文让出地方，不然会压住最后几行字。

**会自己走的皮肤**（现在只有启明）站的位置不固定，点击区和名签由 `_kit/buddies.js` 跟着挪。

**谁露面：** 正在看的这个对话那一只**一直都在**，没事时待机，做完庆祝完回到待机，不走。别的对话里正在干活的才露面，做完就走。

**谁是小螃蟹：** 只在启明里：`self` 而且 `kind` 是 `claude` 的那只画成小螃蟹，别的都是海豹。小螃蟹就是正在和你说话的 Claude。

**`settings`**

| 字段 | 内容 |
| :-- | :-- |
| `open`、`aim` | |
| `title`、`subtitle` | 套件的名字：当前语言的、另一种语言的。只用这两个，别把名字写进皮肤 |
| `on` | 总开关 |
| `skins` | `[{ id, name, on, error }]` |
| `skies` | `[{ id, name, on }]`，`on` 是现在用着的那种 |
| `follow` | `{ name, value, options: [{ value, label, on }] }`：`fixed` 固定、`orca` 跟 Orca 深浅、`clock` 跟钟点 |
| `motion`、`picker`、`language` | 格式和 `follow` 一样 |
| `show` | 也一样，只是 `value` 是数组，能勾几个：`quota` `context` `speed` `cache` |
| `buddies` | `{ name, value, hint }`，`value` 是开或关 |
| `saved` | 没存住时有一句话，平时是 `null` |
| `words` | `on` `off` `skin` `open` `close` |
| 动作 | `toggle()`；`set(项, 值)`；`pick('项:值')`，开关类只写 `'on'`、`'buddies'` |

入口放在 `ctx.place.entry`：`{ left, top, width, height, edge }`，是算好的空位，宽 96，挤的时候只有 30（只够放图标）。`edge` 是 `top` 或 `bottom`：平时在右上角、标签右边；那里连图标都放不下时退到最下面的状态栏，面板就往上开。它可能是 `null`，这时别画。

位置随时会变，在 `place()` 里跟上，**别加过渡动画**：要让开 Orca 的按钮时得一步到位。变宽、搬回右上角由内核管着，空出来稳住三秒才动，设置面板开着时不动，画法不用管。

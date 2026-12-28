# 部件怎么写

给做外观的人。照着这一页写，不用改内核和适配层。能跑的样例都在 `test/bench/`。

## 一个部件分两半

| 哪一半 | 放哪 | 管什么 |
| :-- | :-- | :-- |
| **意思** | `src/parts/<部件>.js` | 要哪些数据、算出要画什么、能做什么动作。只写一遍 |
| **画法** | `src/skins/<皮肤>/draw/<部件>.js` | 画成什么样、挂在哪。每套皮肤各写各的 |

两半靠文件名对上。画法只拿得到“意思”算好的那份结果，拿不到原始数据，所以换皮肤绝不会换掉意思。

## 意思：`src/parts/line.js`

```js
export default {
  id: 'line',                             // 和文件名一样
  scope: 'chat',                          // chat：每个对话一份；window：整个窗口一份
  needs: ['moment', 'input', 'context'],  // 用到哪些数据，只有它们变了才重算

  // 数据 → 要画什么。纯计算，不碰页面。结果和上次一样就不会重画。
  // now 是重算那一刻的时间；要“几分钟后”这类会走的字，needs 里加上 minute。
  view: ({ moment, input, context }, { t, mine, now }) => ({
    now: moment.name,
    button: input.button,
    level: context?.percent ?? 0,
  }),

  // 可选：画法能调的动作。画法里写 ctx.do.send()
  // state、mine 每次现取，要写成 ctx.state，别在参数里拆开，拆开就停在挂上那一刻了。
  actions: (ctx) => ({ send: () => ctx.act.send() }),   // ctx：act set state mine keep panel refreshQuota t

  when: (settings) => settings.buddies,   // 可选：不满足就不挂
  start: { open: false },                 // 可选：部件自己的小状态，view 里从 mine 读，动作里用 keep({ open: true }) 改
  panel: true,                            // 可选：这是个面板，见下。needs 里要有 panel
  always: true,                           // 可选：总开关关了、皮肤挂不上时也在。只有设置入口该用
  fallback: { slot, css, mount },         // 可选：自带的朴素画法，皮肤没画它时用。always 的必须有
};
```

`t('中文', 'English')` 按设置选语言。界面文字都写在“意思”这一半，放在 `words` 里交给画法。

**面板**（`panel: true`）：整个窗口同一时间只开一个，开着哪个在数据 `panel` 里。开关用 `ctx.panel.toggle('models')`、`ctx.panel.close()`。点外面关、按 Esc 关、焦点回输入框、上下左右和回车，都由内核管（`src/page/kernel/panels.js`）；部件给出 `aim`（键盘停在哪个）和动作 `pick(编号)` 就行。关着时不重算，留着关上那一刻的内容；每次打开，`mine` 从 `start` 重新来。打开时要做点事（比如重新问一次 Orca），就写一个叫 `opened` 的动作，内核每次打开都叫它。画法里有搜索框的，`update` 时把框里的字对上 `view.query`，不然字还留在框里。

## 画法：`src/skins/<皮肤>/draw/line.js`

```js
export default {
  slot: 'frame',
  css: `.line { position: absolute; inset: 0; border-top: 2px solid var(--accent); }`,

  mount(ctx, view) {
    const line = ctx.el('div.line');
    ctx.root.append(line);
    return {
      update(view, before) { line.dataset.now = view.now; },  // 要画的变了
      place(where) {},      // 位置或大小变了，画布要在这里重画
      recolor(tokens) {},   // 天色变了，画布要在这里重画；用 CSS 变量的不用管
      sleep(asleep) {},     // 窗口失焦、动静设为静止时是 true
      unmount() {},         // 一般不用写，走 ctx 的东西会自动收
    };
  },
};
```

**一直在变的画面，按钮不重建，只改里面的字。** agent 写字时速率每半秒变一次，整排按钮要是用 `replaceChildren` 重建，按下和松手之间赶上，这一下点击就丢了，键盘焦点和悬停提示也留不住。三条一起做到才行：

- 编号还在的按钮用原来那个，只写变了的字和属性。
- 位置对的别挪，`append`、`insertBefore` 一个已经在页面上的按钮，等于换掉它。
- 里面的字写 `pointer-events: none`。不写的话按下时点中的是里面那个字，字一换照样丢。

样例是 `test/bench/skins/plain/box.js` 的 `keepButtons`，读数条和额度页签都用它。写完用验收的“面板”那步量：`--only 面板 --skin <你的皮肤>`，写字时各按 40 下，一下都不许丢。

**挂在哪（`slot`）：**

| 名字 | 位置 |
| :-- | :-- |
| `backdrop` | 铺满**整个窗口**，垫在最底下，从侧栏、顶栏、状态栏底下穿过去。要配 `ctx.hide('window-back', 'chat-back', 'input-back')`。几个对话并排时只有最大的那个铺满窗口，别的自动退成 `under`，同一份画法两边都能用 |
| `under` | 铺满对话区，**垫在文字和按钮下面**。海、山、雾用它。要配 `ctx.hide('input-back')`，不然被输入框那一条底色盖住 |
| `pane` | 铺满对话区，盖在最上面，发送键也压得住。面板放这里 |
| `frame` | 正好是输入框；等批准时是批准卡片。Orca 在输入框头上挂了提示时（正在重新连接、额度用完这些），连提示一起算，画会自己让到它上面 |
| `tools` | 工具栏里空着的那一段，Orca 自己的按钮都不在里面，照着它画就不会压到。藏掉的按钮让出来的地方也算。空得太少（不到 72）、等批准时没有它，部件会撤掉 |
| `send` | 正好是发送键。用 `ctx.bend` 挪了以后跟着键走，放回原位也跟着 |
| `above` / `below` | 输入框的上沿往上 / 下沿到对话区底边。`above` 里的东西会压在对话文字上（往上翻的时候），放字要自己垫个底 |
| `window` / `overlay` | 整个窗口 / 整个窗口的最上层（弹出的面板）。只给 `scope: 'window'` |

**铺满窗口要留心两件事：** 侧栏和右边栏的字会直接压在画上，那一带的明暗要让字看得清；对话被上下拆开时，海平线会跟着输入框跑到窗口中间，可以用 `ctx.place.chat` 看出来，那时把海画淡一点。别的格子（终端、编辑器）照旧不透明。

**盒子默认不接鼠标，** Orca 的点击照常。要能点的元素自己写 `pointer-events: auto`。

**`ctx` 里有什么：**

| | |
| :-- | :-- |
| `ctx.root` | 自己的 Shadow DOM，样式互不影响 |
| `ctx.el('div.a.b', { text, title }, ...孩子)` | 建元素 |
| `ctx.place` | `{ pane: {width,height}, frame: {left,top,width,height}, tools: {…}, send: {…}, home: {…}, bent, kind: 'input' 或 'prompt' }`，坐标从对话区左上角算起；没有时是 `null`。`send` 是发送键现在的位置，`home` 是它没挪时的位置，`bent` 是现在挪着没有。挂在 `backdrop` 时坐标从窗口左上角算起，`pane` 是整个窗口，多一个 `chat`：对话区在窗口里的位置。整个窗口的部件多一个 `entry`：顶栏里放得下入口的那一块 |
| `ctx.tokens` | 设计变量的实际数值，给画布用：`ctx.tokens.accent` |
| `ctx.canvas('2d')` / `ctx.canvas('webgl')` | 铺满挂载位的画布，返回 `{ node, g, width, height, scale }`，按 CSS 像素画，清晰度和收尾都管好 |
| `ctx.animate((now, 过了多久) => {}, { fps: 12 })` | 动画。返回一个停止函数；自己返回 `false` 也会停。`fps` 写 24、12、8、6、4、3、2、1（或 48）就踩在整拍上，见下面第 2 条。`from` 是最早什么时候开始 |
| `ctx.on(目标, 'click', fn)`、`ctx.after(毫秒, fn)` | 监听和定时 |
| `ctx.do.名字()` | “意思”那一半给的动作 |
| `ctx.image('a.png')`、`ctx.url('a.svg')`、`ctx.text('a.glsl')`、`ctx.bytes('a.bin')` | 素材：画布用的图、元素用的网址、文本、原始字节（`Uint8Array`，几个部件拿到的是同一份，只读） |
| `ctx.hide('input-frame', 'send-face', 'usage-ring', 'model-button', 'input-back', 'chat-back', 'window-back')` | 藏掉 Orca 自己的输入框边框、发送键的样子、用量圈、模型按钮、输入框（和批准卡片）那一条底色、正文区的底色。`window-back` 是侧栏、顶栏、状态栏这些整个窗口的底色，连内容区外那圈细线、左边栏躲着时漏进来的影子。只藏样子，点击和焦点照旧，拆掉时自动还原。画要从正文后面透出来，就得藏 `chat-back` |
| `ctx.headroom(72)` | 请正文区从输入框往上让出这么高，伙伴站在上面才不压字。再叫一次换成新的高度，拆掉时自动还 |
| `ctx.bend({ x, y, inset })` | 把 Orca 的发送键从原位平移 `x`、`y`，输入的字右边让出 `inset`。见下 |
| `ctx.fit(那一行)` | 一行东西装不下时先收起次要的：每个写 `data-rank`，大的先收，`0` 或不写的永远留着。`update` 和 `place` 里都要叫 |
| `ctx.sky`、`ctx.motion` | 现在的天色、动静 |

## 挪发送键

星在海平线上，罗盘和印在板的右上角，挪的都是 Orca 自己那个键：只是平移，点击、焦点、提示、忙时变成停止键，都还是它的。

```js
mount(ctx) {
  const bend = () => {
    const { frame, home, kind } = ctx.place;
    if (kind === 'input' && home) ctx.bend({ x: frame.left + frame.width - 40 - home.left, y: frame.top - 16 - home.top, inset: 56 });
  };
  bend();
  return { place: bend };
}
```

- **照 `home` 算，别照 `send` 算。** `send` 是挪过以后的位置，照它算会越挪越远。
- `mount` 里叫一次，`place` 里再叫一次。数没变就什么都不做，不用自己判断。拆掉时自动还原。
- **任何时候都要点得到，所以不一定真挪。** 被别的东西盖住（`@`、`/` 的列表）、出了窗口或对话区、让出一块以后剩不到 160 像素打字，都会放回原位，空出来再自己挪过去。这时 `ctx.place.bent` 是 `false`，星画在 `send` 里就会跟着回去。画面要两种位置都好看。
- 放回原位时，后台日志里有一行“发送键挪过去以后点不到”，写着是谁挡的。
- 几个部件都叫了，听最后叫的那个。样例在 `test/bench/skins/ink/draw/line.js`。

## 换皮肤漫开

内核做的，画法什么都不用写。新的一套从发送键漫开，0.68 秒，Orca 自己的颜色一起变。漫开时底下已经是活的新页面，照样能点、能打字；`mount` 在漫开之前就跑完了，所以入场动画会和漫开叠在一起，别太长。

动静设为静止、窗口看不见、正在用输入法选字时直接换。

## 四条要守的

1. **监听、定时器、动画都走 `ctx`。** 直接用 `addEventListener`、`setTimeout`、`requestAnimationFrame` 的话，换皮肤时没人替你收，会越积越多。`node cli.mjs size` 会点名。
2. **没事就停。** 不动的时候别留着 `ctx.animate`，一帧都不要画；只有活泼档里伙伴的待机例外，每秒最多 12 次（`{ fps: 12 }`）。窗口失焦、动静设为静止时内核会停掉所有动画，所以画面要在任何一帧停住都好看。失焦但还看得见时（放在旁边那块屏幕上）照样会叫 `update`：发送键、时刻马上来，速率、上下文、缓存最多晚 2 秒，这一下只画一次，别在里面起动画。
   - **一直在动的，踩整拍。** 浏览器一帧只记一个脏矩形，Orca 忙的时候侧栏里又总有个小转圈，所以我们每多要一帧，差不多就是整个窗口重新合成一遍，比画自己那一小块贵得多。一秒 24 拍，大家都落在同一格上，几处同时在动也只合成一次。
   - **走得慢的少画，走得快的只画那一小块。** 直接画在自己画布上的笔（`createPen` 给了 `node`）会留着上一张，`_kit/patch.js` 的 `only` 只重画几块。样例是启明的海：水波每秒 12 张，水下那团光走 24 步，中间那几张水波停在上一刻，边上才接得上。够不够大用 `test/gallery/patch-check.js` 查，差不能超过 5 级。
   - **垫在底下看不见的收掉。** 整块不透明的画布给 `createPen` 写 `solid`，底下的浏览器就不再合成；静态图用完 `display: none`，光擦干净还是要跟着合成的。
   - 改完用 `test/gallery/cost.js` 量，用法在文件开头。
3. **按钮用真的 `<button>`，** 点它不会抢走输入框的焦点和选区，这个内核管好了。
4. **颜色、字号、间距、时长都用变量。** 样式里 `var(--ink)`，画布里 `ctx.tokens.ink`。
5. **批准、提问的卡片里面什么都不碰。** 命令、字、按钮、底色都是 Orca 自己的：不盖、不改、不藏，内核也不给这样的开关。Orca 有意让这类框不跟主题走，免得看不清就点了同意。装饰只画在卡片外面，像启明卡片下沿的光、子午的四个角。`ctx.place.kind` 是 `'prompt'` 时，`pane`、`frame`、`above`、`send` 这几层都在卡片上面，倒影、影子、光晕要在 `frame.top` 之外切掉。改了画法就核一次：先 `theme off`，总开关开着、关着各拍一张，卡片往里缩 4 像素逐像素比，字和底色要一点不差（图标、圆角的边上有几级抗锯齿的差别是正常的）。

写错了不要紧：哪个部件报错，只有它自己不见，别的和 Orca 都照常，原因在后台日志里。画法坏了只算这套皮肤的，换一套它又回来。

## 数据（`needs` 能写的）

| 名字 | 内容 |
| :-- | :-- |
| `moment` | `{ name, since, ask }`。`name`：`idle` 空闲、`think` 思考、`write` 出字、`wait` 等你、`done` 做完（6 秒后回空闲）、`fail` 出错（留到下一轮）。`ask`：等的是 `approval` 批准还是 `question` 回答 |
| `input` | `{ button: 'off' 不能发 / 'send' 能发 / 'stop' 停止键 / 'none', frame: 'input' / 'prompt' / 'none' }` |
| `context` | `{ percent, used, size, estimated }`，读不到是 `null` |
| `speed` | `{ now, average }`，每秒多少 token，按文字估的；没在出字时 `now` 是 `null` |
| `cache` | `{ percent, read, total }`，读不到是 `null`，不会拿 0 充数 |
| `options` | `{ model, models: [{ id, label, hint }], effort, effortLabel, efforts, effortsKnown }`，这个对话真能选的。还没说第一句时用 Orca 菜单里的那份。**有几档强度就给几档，别假设是几档。** `efforts` 空着有两种：`effortsKnown` 是 `true`，真没有强度；是 `false`，Orca 还不知道，这时 `effort`（现在是哪档）照样可能有 |
| `link` | 会话流接得怎样：`opening` 在接（这时的读数是上次看这个对话时的，零点几秒就核好）、`live` 接上了、`lost` 断线了（**读数都是断线前的，要说出来**，`gauges` 给了 `lost`，画淡一点）、`none` 服务端没有会话流、`null` 终端里的对话 |
| `chat` | `{ id, kind: 'session' / 'terminal', host, agent }`，`agent` 是 `claude`、`codex` 这样的代号，认不出是 `null`。终端里的对话只分得出忙和闲 |
| `agents` | `{ known, working, waiting, list: [{ id, state, outcome, agent, title, since, at }] }`，见下 |
| `quota` | `{ known, list: [{ provider, host, balance, windows: [{ name, used, resetsAt, at, exact, from }] }], pages }`，见下 |
| `skins` | `{ current, error, list: [{ id, name: { zh, en }, error, retry }] }`，设置面板用。`error` 是原始原因，别直接给人看；`settings` 部件的 `skins[].error` 已经换成人话 |
| `panel` | 开着哪个面板，没开是 `null` |
| `saved` | `{ ok, reason }`，刚改的设置存住没有 |
| `settings`、`sky`、`motion`、`language`、`window`、`minute` | 设置、天色、动静、语言、窗口有没有焦点、第几分钟（一分钟变一次） |

从 `moment` 到 `chat` 只给 `scope: 'chat'` 的部件。

**`agents.list` 给伙伴用。** 每个干活的 agent 一条，`id` 不变，`state` 依次是：

| `state` | 意思 | 多久 |
| :-- | :-- | :-- |
| `start` | 刚开工 | 3 秒 |
| `work` | 忙 | |
| `wait` | 等人 | |
| `done` | 做完，`outcome` 是 `success` 或 `failure` | 8 秒 |
| `leave` | 离开，之后从名单里消失 | 3 秒 |

自己按停的不庆祝，直接 `leave`。名单不截断，画几只由部件定。排在最前的是等人的。

**`quota` 的每个窗口自带时间。** `at` 是这个数几点测的，请写出来；`exact` 为 `false` 时只知道不晚于 `at`；`used` 为 `null` 表示已经过了重置时间、还没有新读数。`provider` 带 `magpie:` 前缀的是用户网关里的渠道，`claude` 是订阅、`magpie:claude` 是网关里那家，别合到一起画。`host` 是 `source` 的是自己配的接口报的，和本机登的明摆着不是一个号。只有按量付费的有 `balance`：`{ list: [{ currency, amount }], at, spent }`，`spent` 是 7 天花了多少，没报就没有这一项。

`list` 是一台主机一份，读数条按对话在哪台主机去取。`pages` 是并好、排好的，一个号一页：比 `list` 里多 `id` 和 `ids`（并进来的那几份）。面板照它画，别自己再并。

**动作（`act`）：** `send()`、`stop()`、`focusInput()`、`openModelMenu()`、`openUsage()`、`refreshOptions()`（重新问一次模型和强度）、`choose('model' 或 'effort', 值)`、`openChat(会话号, 主机)`。都返回 `{ ok, reason }`。改设置用 `set('motion', 'calm')`，换皮肤用 `set('skin', 'ziwu')`。

## 皮肤：一套一个目录

```
src/skins/<皮肤>/
  skin.json      { "name": { "zh": "启明", "en": "…" }, "order": 1 }     order 小的排前，第一套是默认
  skin.js        四种天色的种子，和这套自己的变量
  draw/          每个部件一个画法，文件名和部件一样；没画的部件用它自带的，都没有就不出现
  assets/        图片（png webp jpg avif svg）、字体（woff2）、文本（glsl json txt）、二进制（bin）
  orca/          配套的 Orca 主题：app-dark.json、terminal-dark.json、app-light.json、terminal-light.json，见下
```

```js
// skin.js
export default {
  skies: {
    // hue 底色偏什么色相 · tint 偏多少 · accent 强调色 · glow 光有多亮（0–1）
    dawn: { hue: 40, tint: 0.012, accent: { h: 45, c: 0.12 }, glow: 0.5 },
    day: {…}, dusk: {…}, night: {…},
  },
  // 可选：加自己的变量，或改掉已有的
  vars: (sky, tokens) => ({ seal: sky.scheme === 'dark' ? '#e0533d' : '#b3321f', 'round-2': '2px' }),
};
```

**配套的 Orca 主题**写在 `orca/`，换皮肤时 Orca 自己的界面、编辑器和终端跟着换。格式就是官方插件主题的（[应用](https://github.com/stablyai/orca/blob/v1.4.322/docs/reference/plugin-themes.md)、[能设哪些变量](https://github.com/stablyai/orca/blob/v1.4.322/docs/reference/plugin-theme-tokens.md)），样例在 `test/bench/skins/ink/orca/`：

```
app-dark.json       { "schemaVersion": 1, "base": "dark", "tokens": { "--background": "#0d1b2a", "--foreground": "#e8eef4", … } }
terminal-dark.json  { "schemaVersion": 1, "mode": "dark", "terminal": { "background": "#0d1b2a", "foreground": "#e8eef4", "red": "#d05050", … } }
```

- 深、浅各一对，缺哪种，那种深浅下就用用户自己的主题。每个文件不超过 16 KB，不能带背景图。
- 底色和文字必须是不透明的纯色，对比度至少 4.5:1，不够的那一对 Orca 会丢掉，用回它自己的。`transparent` 不收。
- 天色不影响它：四种天色共用深浅这两对。
- 要先开一次 `node cli.mjs theme on`，它会装一个只能改颜色的 Orca 插件，装之前先问。改了主题文件，切一下皮肤就能看到。
- 写坏了只是不换颜色，原因在 `node cli.mjs size` 和后台日志里。

**变量由种子算出来，** 对比度自动保证：`ink` 不低于 7:1，其余文字色不低于 4.5:1，连 Orca 对话区的底色一起算进去。

- 底：`surface` `raised` `line` `line-strong`
- 字：`ink` `ink-2` `ink-3`，强调：`accent` `on-accent` `glow`
- 有固定意思的：`idle` `think` `write` `wait` `done` `fail`，`ok` `warn` `full`
- 字号 `text-1`–`text-5`，间距 `space-1`–`space-6`，圆角 `round-1`–`round-3` `round-full`，`shadow`
- 动作 `time-quick` `time-calm` `time-slow`（静止时都是 0）、`ease`，数字字体 `font-number`

深浅永远跟 Orca 走，四种天色在深浅下各有一版。跟着钟点走时，交界前后各 20 分钟慢慢过渡。

**上限：** 公共代码加这套皮肤 600 KB（公共的现在约 181 KB，不会超过 200），素材 1.5 MB。超了这套就挂不上。

**不急的素材名字里带 `.more.`**（`seal.more.bin`）：换皮肤时不等它，漫开走完再送，换皮肤就不会变慢。画法里用 `ctx.later('seal.more.bin', (bytes) => …)` 等它到，到之前也要能看；中途又换走了就不送了。

## 怎么试

```
node cli.mjs install                  装上（Orca 要带 --remote-debugging-port=0 启动）
node cli.mjs skin                     列出皮肤，挂不上的写明原因
node cli.mjs skin ziwu                换过去。改了文件再敲一次就能看到，不用重启、不用刷新
node cli.mjs theme on                 让 Orca 自己的颜色也跟着皮肤换
node cli.mjs size                     每一段多大，顺便检查写法
node cli.mjs install --extra test/bench    带上测试部件：输入框上沿一行字，写着时刻、上下文、几个在干活
node test/orca/play.mjs --orca <可执行文件>   起一份隔离的 Orca 留着反复试，用法写在文件开头
```

改了 `src/parts/` 或内核要重新 `install`。

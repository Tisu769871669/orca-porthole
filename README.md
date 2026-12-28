# 舷窗 Porthole

给 [Orca](https://github.com/stablyai/orca) 桌面版换一扇窗：窗外是黎明的海、观星台，或者水墨远山。输入框边上的光和小动物会告诉你，agent 在想、在写，还是在等你。

![启明：从输入一句话到收到回复](docs/images/qiming.webp)

[English](README_EN.md) · 社区作品，与 Stably AI / Orca 没有隶属关系。图里都是演示数据。

## 三套皮肤

随时切换，不用重启 Orca，正在打的字也不会丢。

**启明** · 黎明的海。发送键是海平线上的星。小螃蟹是正在和你说话的 Claude，来来去去的海豹是别的正在干活的 agent。

| 深色 | 浅色 |
| --- | --- |
| ![启明深色](docs/images/qiming-dark.webp) | ![启明浅色](docs/images/qiming-light.webp) |

**子午** · 观星台。发送键是黄铜罗盘，能发送时指针转到正北。猫头鹰在刻度尺上一格一格地跳。

![子午动态演示](docs/images/ziwu.webp)

| 深色 | 浅色 |
| --- | --- |
| ![子午深色](docs/images/ziwu-dark.webp) | ![子午浅色](docs/images/ziwu-light.webp) |

**远山** · 水墨。发送键是一方朱砂印。墨兔在山脊上蹦，忙的时候捣药、采草。

![远山动态演示](docs/images/yuanshan.webp)

| 深色 | 浅色 |
| --- | --- |
| ![远山深色](docs/images/yuanshan-dark.webp) | ![远山浅色](docs/images/yuanshan-light.webp) |

## 能做什么

- **一眼看出状态。** 在想、在写、等你批准、做完、出错，光的样子各不相同。
- **小动物替你盯着。** 每个正在干活的 agent 是一只。等你的时候它会举起灯，点它就跳到那个对话。
- **读数在手边。** 剩余额度、上下文、生成速度、缓存命中率。点开看每个账号的用量和重置时间。
- **换模型、换推理强度。** 点一下就换，也可以改回用 Orca 原来的菜单。
- **坏了就退回原样。** 哪一块出错就收掉哪一块，Orca 照常用。

| 选模型 | 看额度 | 设置 |
| --- | --- | --- |
| ![选择模型](docs/images/models.webp) | ![额度详情](docs/images/quota.webp) | ![设置面板](docs/images/settings.webp) |

## 安装

需要 Orca 桌面版（在 1.4.323、1.4.324 上验收过）和 [Node.js](https://nodejs.org/) 22 以上，没有别的依赖。装之前请先看一眼[安全](#安全)。

> 装过 Orca Obsidian Prism 的，先在旧目录里运行 `npm run uninstall:skin`，再往下做，顺序不能反。想带上原来的语言、动静和总开关，第 2 步改用 `node cli.mjs install --import "<旧目录>"`。

1. 下载 [Releases](https://github.com/Tisu769871669/orca-porthole/releases/latest) 里的压缩包，解压到一个以后不会再挪的地方，开机启动会指着这个文件夹。也可以用 Git：

   ```sh
   git clone https://github.com/Tisu769871669/orca-porthole.git
   cd orca-porthole
   ```

2. 在这个文件夹里运行：

   ```sh
   node cli.mjs install
   ```

3. **完全退出 Orca**，托盘里的也要退，再重新打开：

   - **Windows：** 从桌面、开始菜单或任务栏的快捷方式打开，安装时已经给它们加好了参数。
   - **macOS：** `open -a Orca --args --remote-debugging-port=0`
   - **Linux：** `/opt/Orca/orca-ide --remote-debugging-port=0`

   macOS 和 Linux 每次打开 Orca 都要带上这个参数。

打开一个对话，几秒后就能看到。想让 Orca 的侧栏和终端也跟着换颜色，再运行 `node cli.mjs theme on`。它会装一个只管颜色的小插件，装之前先问你；`node cli.mjs theme off` 换回来。

## 没出现怎么办

开着 Orca，打开一个对话，在舷窗的文件夹里运行：

```sh
node cli.mjs status
node cli.mjs check
```

- **后台没在跑：** 再运行一次 `node cli.mjs install`。
- **窗口是 0 个，或者在等 Orca：** 多半是没有完全退出过 Orca。Windows 上安装时没找到快捷方式的话，在 PowerShell 里运行 `& "$env:LOCALAPPDATA\Programs\orca\Orca.exe" --remote-debugging-port=0`。
- **有打 ✗ 的：** 下面一行写着会有什么影响，多半是 Orca 刚升级。
- **小动物只是圆点，背景不会动：** 这台电脑的浏览器内核用不了 WebGL 2，别的功能不受影响。

## 换皮肤和设置

点标签右边的“舷窗”，标签太多放不下时它在最下面的状态栏。皮肤、天色、读数、语言都在里面。动静分活泼、安静、静止三档，小动物只在活泼档到处走。

命令行也能换：

```sh
node cli.mjs skin             # 有哪几套，现在是哪套
node cli.mjs skin yuanshan    # qiming 启明，ziwu 子午，yuanshan 远山
node cli.mjs help             # 全部命令
```

<details>
<summary>可选的自定义额度接口</summary>

运行 `node cli.mjs quota-url "<网址>"`，用 `node cli.mjs quota-url off` 关闭。请使用 HTTPS。明文 HTTP 只接受本机或内网地址。接口应返回 JSON，每条必须带采集时间 `readAt`。

```json
{"providers":[
  {"provider":"claude","readAt":"2026-12-25T16:49:00+08:00",
   "windows":[{"name":"session","used":85},{"name":"weekly","used":12,"resetsAt":"2026-12-29T20:00:00+08:00"}]},
  {"provider":"deepseek","readAt":"2026-12-25T16:49:00+08:00",
   "balance":{"amount":100.5,"currency":"CNY"},"spent7d":{"amount":1.98,"currency":"USD"}}
]}
```

`used` 是已用百分比。每周重置时间有助于识别同一账号。按量付费可提供余额和可选的七天花费。无法确认是同一账号的读数会分开显示。

</details>

## 更新

1. `node cli.mjs stop`
2. `git pull`；下压缩包的，删掉旧的 `src` 文件夹，再把新版解压到原处
3. `node cli.mjs install`

设置会保留，不用重启 Orca。

## 卸载

开着 Orca 运行：

```sh
node cli.mjs uninstall
```

窗口、快捷方式、开机启动和它自己的文件都会还原，然后就可以删掉文件夹。再完全退出一次 Orca，正常打开，调试端口也就关了。

## 已知的限制

- macOS 还没在真机上跑过，也没有开机启动，重启电脑后要再运行一次 `node cli.mjs install`。愿意帮忙试的话，欢迎提 issue 告诉我结果。
- Windows 上有人在日常用。Linux 是在真的 Orca 里用模拟的对话验收的。
- Orca 更新很勤，升级后可能有些地方对不上，对不上的那一块会退回 Orca 原样。
- 界面有中文和英文，命令行的提示目前只有中文。

## 安全

- **它靠 Orca 的调试端口工作。** 端口号随机，只听本机，但没有密码：你电脑上别的程序也能连进来控制 Orca。介意就别装。
- 不改 Orca 的程序文件，随时能卸干净。
- 没有遥测，也没有我们自己的服务器。设置和读数只存在你的电脑上，远端对话和额度走的是 Orca 自己的连接。只有你自己填了额度接口，它才会去读那个网址。

## 自己做一套皮肤

[部件怎么写](docs/writing-parts.md) · [架构](docs/architecture.md) · [接入方式](docs/integration.md) · [部件清单](docs/parts.md)

## 许可证

代码和小动物的图都是 [MIT](LICENSE)：随便用、随便改，留着署名就行。字体按各自的 OFL，厂商标识归各自的公司，详见[第三方声明](THIRD_PARTY_NOTICES.md)。

功能思路参考过 [Obsidian Prism](https://github.com/RMvdesi/obsidian-prism)，不含它的代码和素材。

## 谁做的

[Tisu769871669](https://github.com/Tisu769871669) 定方向和验收，代码大多是 Claude 写的，小动物也是它画的，公开前的收尾由 GPT 和 Gemini 完成。

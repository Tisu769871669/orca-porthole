# 架构

舷窗由一个 Node.js 后台进程和每个 Orca 窗口里的一组脚本组成。后台负责连接和保存设置，窗口负责显示和交互。具体用了哪些 Orca 接口，见[接入方式](integration.md)。

## 一次对话如何显示出来

1. **后台**（`src/daemon/`）从 Orca 的用户目录读取调试端口，找到桌面窗口，把公共脚本和当前皮肤送进页面。窗口刷新或 Orca 重启后会重新连接。
2. **适配层**（`src/page/adapter/`）认出对话区、输入框和发送键，订阅会话事件。选择模型、切换推理强度等操作也从这里交给 Orca。界面升级后可用 `node cli.mjs check` 检查哪些位置和接口还能找到。
3. **内核**（`src/page/kernel/`）汇总状态，管理挂载点、面板、天色和动画。各部件共用一套调度器，失焦时停下动画。
4. **部件**（`src/parts/`）把需要的状态转为显示数据。比如 `gauges` 算出还剩多少额度，皮肤的 `draw/gauges.js` 决定画在哪里。单个部件出错时只撤下它自己。

## 皮肤

每套皮肤在 `src/skins/<名称>/` 里，包含调色板、各部件的画法、素材和可选的 Orca 配色。共用画法在 `_kit/`。增加一套皮肤可以从[部件清单](parts.md)和[编写示例](writing-parts.md)开始。

换皮肤时窗口不刷新，保留草稿、选区和滚动位置。公共代码上限 200 KB，加上当前皮肤不超过 600 KB，素材上限 1.5 MB。名字带 `.more.` 的素材等切换完成后再送。用 `node cli.mjs size` 查看实际大小。

## 本地数据

配置目录在 Windows 的 `%APPDATA%\porthole`、macOS 的 `~/Library/Application Support/porthole` 或 Linux 的 `$XDG_CONFIG_HOME/porthole`（默认 `~/.config/porthole`）。这里保存设置、额度读数、日志和还原主题所需的记录。自定义额度网址也会保存在这里。首次安装可用 `--import` 从旧版的 `user-config.state.json` 读取语言、动效和总开关。

## 修改与验证

运行时不需要构建。修改生成文件的源材料后，按需在仓库根目录执行下列命令。

| 修改内容 | 重新生成 |
| --- | --- |
| 颜色表 | `node tools/orca-themes.mjs`，随后用 `node tools/check-skins.mjs` 查对比度 |
| 界面文字 | `python3 tools/fonts.py <字体缓存目录>`，自动从上游下载缺少的字体 |
| 印章字形 | 下载字体后运行 `python3 tools/seals.py <同一目录>` |
| 伙伴素材或播放逻辑 | `python3 tools/companions.py` |

字体与印章工具需要 Python 3、fontTools 和 Brotli。单元测试只需 Node.js 22 或更新版本，运行 `npm test`。

Linux 上可以用 Xvfb 和解开的 Orca 桌面版、服务端做集成测试。测试创建临时用户目录，使用模拟 agent 和虚构额度。省略 `--server` 会跳过远端对话。

```sh
node test/orca/accept.mjs --orca /path/to/desktop/orca-ide --server /path/to/server/bin/orca-ide --skin qiming,ziwu,yuanshan
```

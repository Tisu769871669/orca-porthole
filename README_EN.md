# Porthole · 舷窗

Open a different window on [Orca](https://github.com/stablyai/orca) desktop: a sea at dawn, an observatory, or misty ink hills. Light and little companions beside the input show when an agent is thinking, writing, or waiting on you.

![First Light: from typing a message to getting a reply](docs/images/qiming.webp)

[中文](README.md) · Community project, unaffiliated with Stably AI / Orca. All screenshots use demo data.

## Three skins

Switch anytime without restarting Orca—nothing you are typing gets lost.

**First Light** · A sea at dawn. The send button is a star on the horizon. The little crab is the Claude talking with you; seals come and go for other active agents.

| Dark | Light |
| --- | --- |
| ![First Light dark](docs/images/qiming-dark.webp) | ![First Light light](docs/images/qiming-light.webp) |

**Meridian** · An observatory. The send button is a brass compass whose needle turns due north when you can send. Owls hop notch by notch along the scale.

![Meridian demo](docs/images/ziwu.webp)

| Dark | Light |
| --- | --- |
| ![Meridian dark](docs/images/ziwu-dark.webp) | ![Meridian light](docs/images/ziwu-light.webp) |

**Far Hills** · Ink wash. The send button is a vermilion seal. Ink rabbits bound across the ridge, pounding herbs and foraging when busy.

![Far Hills demo](docs/images/yuanshan.webp)

| Dark | Light |
| --- | --- |
| ![Far Hills dark](docs/images/yuanshan-dark.webp) | ![Far Hills light](docs/images/yuanshan-light.webp) |

## What it does

- **Read the room at a glance.** Thinking, writing, waiting for approval, done, or failed—each has its own glow.
- **Companions keep watch for you.** One per active agent. When an agent is waiting on you, its companion lifts a lantern; click it to jump straight to that chat.
- **Metrics within reach.** Remaining quota, context usage, generation speed, and cache hit rate. Click quota to check per-account usage and reset times.
- **Switch models and reasoning effort.** Change them in a click, or switch back to Orca's native menus anytime.
- **Fails back cleanly.** If a part breaks, only that part steps aside and Orca keeps working as usual.

| Model picker | Quota | Settings |
| --- | --- | --- |
| ![Model picker](docs/images/models.webp) | ![Quota details](docs/images/quota.webp) | ![Settings panel](docs/images/settings.webp) |

## Install

Requires Orca desktop (verified on 1.4.323 and 1.4.324) and [Node.js](https://nodejs.org/) 22 or later—no extra dependencies. Please read [Security](#security) before installing.

> If you previously installed Orca Obsidian Prism, run `npm run uninstall:skin` in its old folder first—do not reverse the order. To carry over your language, motion, and master switch settings, use `node cli.mjs install --import "<old-folder>"` in step 2.

1. Download the zip from [Releases](https://github.com/Tisu769871669/orca-porthole/releases/latest) and extract it somewhere you will not move later—login startup points to this folder. Or clone with Git:

   ```sh
   git clone https://github.com/Tisu769871669/orca-porthole.git
   cd orca-porthole
   ```

2. In that folder, run:

   ```sh
   node cli.mjs install
   ```

3. **Quit Orca completely**—including the tray icon—then launch it again:

   - **Windows:** Launch from your desktop, Start menu, or taskbar shortcut; the installer already added the required flag.
   - **macOS:** `open -a Orca --args --remote-debugging-port=0`
   - **Linux:** `/opt/Orca/orca-ide --remote-debugging-port=0`

   On macOS and Linux, pass this flag every time you launch Orca.

Open a chat and Porthole appears within a few seconds. To let Orca's sidebar and terminal match your skin's colors too, run `node cli.mjs theme on`. It asks before installing a tiny color-only plugin; run `node cli.mjs theme off` to switch back.

## Nothing showing up?

With Orca open to a chat, run these inside the Porthole folder:

```sh
node cli.mjs status
node cli.mjs check
```

- **Background process is not running:** Run `node cli.mjs install` again.
- **Zero windows, or waiting for Orca:** Orca probably was not fully quit before relaunching. On Windows, if the installer could not find a shortcut, run `& "$env:LOCALAPPDATA\Programs\orca\Orca.exe" --remote-debugging-port=0` in PowerShell.
- **Checks marked ✗:** The line beneath explains what is affected—usually right after an Orca update.
- **Companions appear as dots and the background stays still:** WebGL 2 is unavailable in this browser engine; everything else still works.

## Skins and settings

Click "Porthole" to the right of the tab bar—or in the bottom status bar if the tabs are full. Skins, sky, readouts, and language are all inside. Motion has three levels: Lively, Calm, and Still; companions only roam in Lively mode.

You can also switch from the command line:

```sh
node cli.mjs skin             # list skins and show the active one
node cli.mjs skin yuanshan    # qiming (First Light), ziwu (Meridian), yuanshan (Far Hills)
node cli.mjs help             # all commands
```

<details>
<summary>Optional custom quota endpoint</summary>

Run `node cli.mjs quota-url "<url>"` to enable it, or `node cli.mjs quota-url off` to disable it. Use HTTPS; plain HTTP is allowed only for localhost and private network addresses. The endpoint should return JSON with a measurement timestamp (`readAt`) on every entry.

```json
{"providers":[
  {"provider":"claude","readAt":"2026-12-25T16:49:00+08:00",
   "windows":[{"name":"session","used":85},{"name":"weekly","used":12,"resetsAt":"2026-12-29T20:00:00+08:00"}]},
  {"provider":"deepseek","readAt":"2026-12-25T16:49:00+08:00",
   "balance":{"amount":100.5,"currency":"CNY"},"spent7d":{"amount":1.98,"currency":"USD"}}
]}
```

`used` is the percentage used. Weekly reset times help match the same account across hosts. Pay-as-you-go accounts can report a balance and optional 7-day spend. Entries that cannot be matched to the same account are shown separately.

</details>

## Update

1. `node cli.mjs stop`
2. `git pull`; if you installed from a zip, delete the old `src` folder and extract the new release in place
3. `node cli.mjs install`

Your settings are preserved, and there is no need to restart Orca.

## Uninstall

With Orca running, execute:

```sh
node cli.mjs uninstall
```

Windows, shortcuts, login startup, and Porthole's own files are all restored and cleaned up, after which you can delete the folder. Quit Orca completely and launch it normally to close the debugging port.

## Known limitations

- macOS has not been tested on real hardware yet and has no login startup—run `node cli.mjs install` again after rebooting. If you try it on a Mac, please open an issue to let us know how it goes.
- Windows is used daily; Linux was verified in a real Orca instance with simulated chats.
- Orca updates frequently, so some pieces may lose their anchor after an upgrade; anything affected falls back to Orca's default UI.
- The UI supports Chinese and English, while CLI messages are currently in Chinese only.

## Security

- **Porthole works over Orca's local debugging port.** The port is random and listens only on localhost, with no password: other programs on your computer can also connect and control Orca. Do not install it if you are uncomfortable with that.
- It never modifies Orca's application files and uninstalls cleanly anytime.
- No telemetry and no backend servers of our own. Settings and readings stay on your machine, while remote chats and quota refreshes use Orca's own connections. Porthole only contacts an external URL if you configure a custom quota endpoint.

## Make your own skin

[Writing parts](docs/writing-parts.md) · [Architecture](docs/architecture.md) · [Integration](docs/integration.md) · [Parts reference](docs/parts.md) *(in Chinese)*

## License

The code and companion artwork are [MIT](LICENSE)—free to use and modify as long as you keep the attribution. Fonts remain under their respective OFL licenses, and provider marks belong to their respective owners; see [Third-Party Notices](THIRD_PARTY_NOTICES.md).

Inspired in concept by [Obsidian Prism](https://github.com/RMvdesi/obsidian-prism), with none of its code or assets.

## Who made this

[Tisu769871669](https://github.com/Tisu769871669) set the direction and decided what was ready to ship. Claude wrote most of the code and drew the animals; GPT and Gemini did the final work before release.

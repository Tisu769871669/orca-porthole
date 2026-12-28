// 验收用的小实验室：在临时目录里起一份完全隔离的 Orca，用完按自己记下的进程号停掉，目录删干净。
// 只在 Linux 上跑，需要 Xvfb 和一份解开的 Orca 安装包。
import { spawn, execFile, execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { DOM_ATTR, PAGE_KEY } from '../../src/identity.mjs';
import { CdpConnection } from '../../src/daemon/cdp.mjs';
import { isOrcaWindow, readDebugPort } from '../../src/daemon/orca-link.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const CLI = path.resolve(HERE, '../../cli.mjs');

/** 同一个工作区同一时间只许开一份：Orca 很吃机器，两份一起跑还会互相拖到超时。不同工作区各开各的。 */
export function lockLab() {
  const file = path.join(os.tmpdir(), `suite-lab-${createHash('sha256').update(CLI).digest('hex').slice(0, 10)}.lock`);
  try {
    const other = Number(fs.readFileSync(file, 'utf8'));
    process.kill(other, 0);
    console.error(`这个工作区已经开着一份 Orca（进程号 ${other}），等它完了再来`);
    process.exit(2);
  } catch {}
  fs.writeFileSync(file, String(process.pid));
  process.on('exit', () => fs.rmSync(file, { force: true }));
}

export async function until(what, check, { timeoutMs = 10_000, everyMs = 60 } = {}) {
  const end = Date.now() + timeoutMs;
  let last;
  for (;;) {
    try { last = await check(); if (last) return last; } catch (error) { last = error.message; }
    if (Date.now() > end) throw new Error(`等不到：${what}（最后看到 ${JSON.stringify(last)}）`);
    await wait(everyMs);
  }
}

export class Lab {
  constructor(orca) {
    this.orca = orca;
    this.dir = fs.mkdtempSync(path.join(os.tmpdir(), 'suite-lab-'));
    this.config = path.join(this.dir, 'config');
    this.dataDir = path.join(this.config, 'orca');
    this.env = {
      PATH: `${path.join(this.dir, 'bin')}:/usr/bin:/bin`, HOME: path.join(this.dir, 'home'), USER: 'tester', LANG: 'C.UTF-8', SHELL: '/bin/bash',
      XDG_CONFIG_HOME: this.config, XDG_DATA_HOME: path.join(this.dir, 'data'), XDG_CACHE_HOME: path.join(this.dir, 'cache'),
      XDG_STATE_HOME: path.join(this.dir, 'state'), XDG_RUNTIME_DIR: path.join(this.dir, 'rt'), TMPDIR: path.join(this.dir, 'tmp'),
    };
    for (const dir of ['bin', 'home', 'config', 'data', 'cache', 'state', 'rt', 'tmp']) fs.mkdirSync(path.join(this.dir, dir), { mode: 0o700 });
    fs.copyFileSync(path.join(HERE, 'fake-agent.cjs'), path.join(this.dir, 'bin', 'gemini'));
    fs.chmodSync(path.join(this.dir, 'bin', 'gemini'), 0o755);
  }

  async startScreen(size = '1280x860') {
    let number = 90 + (process.pid % 400);
    while (fs.existsSync(`/tmp/.X11-unix/X${number}`) || fs.existsSync(`/tmp/.X${number}-lock`)) number += 1; // 别的工作区也在开
    this.screen = spawn('Xvfb', [`:${number}`, '-screen', '0', `${size}x24`, '-nolisten', 'tcp'], { stdio: 'ignore' });
    this.env.DISPLAY = `:${number}`;
    this.socket = `/tmp/.X11-unix/X${number}`;
    await until('虚拟屏幕', () => fs.existsSync(this.socket));
  }

  async startOrca() {
    this.app = spawn(this.orca, ['--no-sandbox', '--remote-debugging-port=0', `--user-data-dir=${this.dataDir}`, '--password-store=basic'], { env: this.env, stdio: 'ignore', detached: true });
    await until('Orca 窗口', async () => {
      const port = readDebugPort(this.dataDir);
      const list = port && await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
      this.target = list && list.find((item) => isOrcaWindow(item));
      return this.target;
    }, { timeoutMs: 40_000, everyMs: 200 });
    this.page = await CdpConnection.open(this.target.webSocketDebuggerUrl);
    await until('界面画好', () => this.eval('Boolean(document.querySelector("#root")?.firstElementChild && window.api)'), { timeoutMs: 20_000 });
  }

  /** 整个浏览器那一头的调试连接：开窗口、录合成过程用，用完自己关。 */
  async browser() {
    const { webSocketDebuggerUrl } = await (await fetch(`http://127.0.0.1:${readDebugPort(this.dataDir)}/json/version`)).json();
    return CdpConnection.open(webSocketDebuggerUrl);
  }

  async stopOrca() {
    this.page?.close();
    const { app } = this;
    if (!app || app.exitCode !== null || app.signalCode) return;
    const gone = new Promise((resolve) => app.once('exit', resolve));
    app.kill('SIGTERM');
    if (await Promise.race([gone.then(() => true), wait(12_000)]) !== true) app.kill('SIGKILL');
    await gone;
    fs.rmSync(path.join(this.dataDir, 'DevToolsActivePort'), { force: true });
  }

  async eval(expression, { userGesture = false } = {}) {
    const reply = await this.page.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, userGesture });
    if (reply.exceptionDetails) throw new Error(reply.exceptionDetails.exception?.description ?? reply.exceptionDetails.text);
    return reply.result.value;
  }

  async click(selectorOrText) {
    const at = await until(`按钮 ${selectorOrText}`, () => this.eval(`(() => {
      const want = ${JSON.stringify(selectorOrText)};
      const shown = (n) => { const r = n.getBoundingClientRect(); return r.width && r.height; };
      const all = want.startsWith('css:') ? [...document.querySelectorAll(want.slice(4))]
        : [...document.querySelectorAll('button,[role=menuitem],[role=option],[cmdk-item]')].filter((n) => ((n.getAttribute('aria-label') ?? '') + '|' + n.innerText).includes(want));
      const node = all.find(shown);
      if (!node) return null;
      const r = node.getBoundingClientRect();
      return [r.x + Math.min(r.width / 2, 60), r.y + Math.min(r.height / 2, 14)];
    })()`), { timeoutMs: 15_000 });
    for (const type of ['mousePressed', 'mouseReleased']) {
      await this.page.send('Input.dispatchMouseEvent', { type, x: at[0], y: at[1], button: 'left', clickCount: 1 });
    }
  }

  /** 换成指定的窗口大小和缩放（1、1.25、1.5），像真的在那种屏幕上一样。 */
  async resize(width, height, scale = 1) {
    if (!width) { // 0 是还原
      await this.page.send('Emulation.clearDeviceMetricsOverride');
      return this.eval('delete navigator.windowControlsOverlay?.getTitlebarAreaRect; window.dispatchEvent(new Event("resize"))');
    }
    await this.eval('window.__bar ??= navigator.windowControlsOverlay ? innerWidth - navigator.windowControlsOverlay.getTitlebarAreaRect().width : 0');
    await this.page.send('Emulation.setDeviceMetricsOverride', { width: Math.round(width / scale), height: Math.round(height / scale), deviceScaleFactor: scale, mobile: false });
    // 窗口右上角那三个按钮不归页面管，模拟大小时它们的位置要一起仿出来。
    await this.eval(`(() => { const bar = navigator.windowControlsOverlay; if (!bar) return; bar.getTitlebarAreaRect = () => new DOMRect(0, 0, innerWidth - window.__bar, 35); window.dispatchEvent(new Event('resize')); })()`);
    return wait(400);
  }

  async shot(file) {
    const { data } = await this.page.send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(file, Buffer.from(data, 'base64'));
  }

  async key(key, { code = key, keyCode, modifiers = 0, text } = {}) {
    const known = { Enter: 13, Escape: 27, ArrowLeft: 37, ArrowUp: 38, ArrowRight: 39, ArrowDown: 40, Tab: 9, Backspace: 8 };
    for (const type of ['keyDown', 'keyUp']) await this.page.send('Input.dispatchKeyEvent', { type, key, code, windowsVirtualKeyCode: keyCode ?? known[key] ?? key.toUpperCase().charCodeAt(0), modifiers, ...(type === 'keyDown' && (text ?? (key === 'Enter' ? '\r' : null)) ? { text: text ?? '\r' } : {}) });
  }

  /** 像输入法那样：没上屏的字。空串是取消，定下来用 commit。 */
  compose(text) { return this.page.send('Input.imeSetComposition', { text, selectionStart: text.length, selectionEnd: text.length }); }
  commit(text) { return this.page.send('Input.insertText', { text }); }

  /** hold：按住多久才松手，人点一下大约 100 毫秒。 */
  async point(x, y, type = 'click', hold = 0) {
    if (type === 'move') return this.page.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
    for (const name of ['mousePressed', 'mouseReleased']) {
      await this.page.send('Input.dispatchMouseEvent', { type: name, x, y, button: 'left', clickCount: 1 });
      if (hold && name === 'mousePressed') await wait(hold);
    }
    return undefined;
  }

  /** 新手导览说不准什么时候弹，弹出来会抢走输入。开对话时偶尔还会点到标签上的关闭，弹出“停止此聊天”，也取消掉。 */
  dismissTour() {
    return this.eval(`(() => { const b = [...document.querySelectorAll('button')].find((n) => /Skip tour|跳过导览/.test((n.getAttribute('aria-label') ?? '') + n.innerText) || (/^(取消|Cancel)$/.test(n.innerText.trim()) && n.closest('[role=dialog], [role=alertdialog]')?.innerText.includes('Gemini'))); b?.click(); return Boolean(b); })()`);
  }

  async type(text) {
    await until('字打进输入框', async () => {
      if (await this.dismissTour()) await wait(400);
      await this.click('css:[data-composer-field] [contenteditable=true]');
      const held = () => this.eval(`document.querySelector('[data-composer-field] [contenteditable=true]').innerText`);
      if (!(await held()).includes(text)) await this.page.send('Input.insertText', { text });
      await wait(150);
      return (await held()).includes(text);
    }, { timeoutMs: 20_000, everyMs: 500 });
  }

  async say(text) {
    await this.type(text);
    await until('发送键亮起', () => this.eval('!document.querySelector(\'[data-composer-field] [class~="group/toolbar"] > :last-child > :last-child button\').disabled'), { timeoutMs: 20_000 });
    for (const type of ['keyDown', 'keyUp']) {
      await this.page.send('Input.dispatchKeyEvent', { type, key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, ...(type === 'keyDown' ? { text: '\r' } : {}) });
    }
  }

  async openChat() {
    await this.eval(`(async () => { await window.api.telemetrySetOptIn(false); await window.api.settings.set({ nativeChatPermissionMode: 'ask', theme: 'dark', uiLanguage: 'zh' }); })()`);
    // 新手引导和导览会陆续弹出来，见一个关一个，直到新标签菜单里能看到假 agent。
    await until('新标签菜单里的假 agent', async () => {
      const state = await this.eval(`(() => {
        const text = (n) => (n.getAttribute('aria-label') ?? '') + n.innerText;
        const buttons = [...document.querySelectorAll('button')].filter((n) => n.getClientRects().length);
        const skip = buttons.find((n) => /Set up later|稍后设置|以后再说|Skip tour|跳过导览/.test(text(n)));
        if (skip) { skip.click(); return 'skipped'; }
        if ([...document.querySelectorAll('[role=menuitem],[role=option],[cmdk-item]')].some((n) => /Gemini/.test(n.innerText))) return 'menu';
        return 'none';
      })()`);
      if (state === 'none') {
        await this.click('css:button[aria-label="新标签页"], button[aria-label="New tab"]');
        await wait(700);
      }
      return state === 'menu';
    }, { timeoutMs: 40_000, everyMs: 500 });
    await this.click('Gemini');
    await until('输入框', () => this.eval('Boolean(document.querySelector(".native-chat-composer-card"))'), { timeoutMs: 20_000 });
    for (let i = 0; i < 4; i += 1) { await wait(300); await this.dismissTour(); }
  }

  /** 去隔离目录里的另一个工作区，没有就建一个。已经知道编号的直接写编号。 */
  async visit(name) {
    const dir = path.join(this.dir, 'home', name);
    const known = name.includes('::');
    if (!known) fs.mkdirSync(dir, { recursive: true });
    return this.eval(`(async () => {
      const call = (method, params) => window.api.runtime.call({ method, params });
      let id = ${JSON.stringify(known ? name : null)};
      if (!id) {
        await call('repo.add', { path: ${JSON.stringify(dir)}, kind: 'folder' });
        id = (await call('worktree.ps', { limit: 50 })).result.worktrees.find((tree) => tree.worktreeId.endsWith(${JSON.stringify(name)})).worktreeId;
      }
      await call('worktree.activate', { worktree: 'id:' + id, navigation: 'host' });
    })()`);
  }

  /** 在现在这个工作区再开一个假 agent 的对话。 */
  async newChat() {
    // 侧栏里的工作区也写着 Gemini Chat，只认菜单里单写一个名字的那条。
    const item = () => this.eval(`(() => { const n = [...document.querySelectorAll('[role=menuitem],[role=option],[cmdk-item]')].find((x) => /^Gemini$/.test(x.innerText.trim())); const b = n?.getBoundingClientRect(); return b?.width ? [b.x + 20, b.y + b.height / 2] : null; })()`);
    // 工作区刚打开还在排版，弹出的菜单会被它收掉。开着 0.4 秒还在才点，不在了就重新点开。
    const at = await until('新标签菜单里的假 agent', async () => {
      if (!await item()) {
        await this.click('css:button[aria-label="新标签页"], button[aria-label="New tab"]');
        await until('菜单弹出来', item, { timeoutMs: 1500 });
      }
      await wait(400);
      return item();
    }, { timeoutMs: 12_000 });
    await this.point(...at);
  }

  /** 跑一次我们自己的命令，用的是隔离目录。 */
  cli(...args) {
    return new Promise((resolve) => {
      execFile(process.execPath, [CLI, ...args, '--orca-data', this.dataDir], { env: this.env, timeout: 40_000 }, (error, stdout, stderr) => {
        resolve({ code: error ? error.code ?? 1 : 0, out: stdout + stderr });
      });
    });
  }

  suite(expression) {
    return this.eval(`(() => { const suite = globalThis[Symbol.for(${JSON.stringify(PAGE_KEY)})]; return ${expression}; })()`);
  }

  /** 我们能点的东西有没有压着 Orca 的按钮、跑出窗口、被切掉一截。返回一句句问题，没有就是空数组。 */
  overlaps() {
    return this.eval(`(() => {
      const wrong = [];
      const box = (n) => n.getBoundingClientRect();
      const seen = (n) => { const b = box(n); return b.width > 1 && b.height > 1 && getComputedStyle(n).visibility !== 'hidden'; };
      // 标签多得要滚时，滚出去的那一截看不见，不算。
      const clipped = (n) => { const b = box(n); const strip = n.closest('[data-tab-strip-scroller]'); if (!strip) return b; const s = box(strip); return { left: Math.max(b.left, s.left), right: Math.min(b.right, s.right), top: b.top, bottom: b.bottom }; };
      const hosts = [...document.querySelectorAll('[${DOM_ATTR}]')].filter((n) => n.shadowRoot && !['chooser', 'probe'].includes(n.getAttribute('${DOM_ATTR}'))); // 测试自己的两个小框不算
      const mine = hosts.flatMap((host) => [...host.shadowRoot.querySelectorAll('button, [role=dialog]')].filter(seen).map((n) => ({ who: host.getAttribute('${DOM_ATTR}'), panel: n.matches('[role=dialog]') || Boolean(n.closest('[role=dialog]')), n, b: box(n) })));
      const theirs = [...document.querySelectorAll('button, input, a[href], [data-tab-id]')].filter((n) => seen(n) && !n.closest('[data-native-chat-dock-transcript]')).map((n) => ({ name: n.getAttribute('aria-label') ?? n.dataset.tabTitle ?? n.innerText.slice(0, 12), b: clipped(n) }));
      const hit = (a, b) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 0.5 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 0.5;
      for (const { who, panel, n, b } of mine) {
        const name = who + '「' + (n.getAttribute('aria-label') ?? n.innerText).replace(/\\s+/g, ' ').slice(0, 14) + '」';
        const inner = panel && !n.matches('[role=dialog]'); // 面板里能滚，滚出去的不算出界
        if (!inner && (b.left < -0.5 || b.top < -0.5 || b.right > innerWidth + 0.5 || b.bottom > innerHeight + 0.5)) wrong.push(name + ' 出了窗口 ' + [b.left, b.top, b.right, b.bottom].map(Math.round));
        if (!panel) for (const their of theirs) if (hit(b, their.b)) wrong.push(name + ' 压着 Orca 的「' + their.name + '」');
        if (!panel && n.scrollWidth > n.clientWidth + 1 && getComputedStyle(n).textOverflow !== 'ellipsis') wrong.push(name + ' 被切掉一截');
      }
      return wrong;
    })()`);
  }

  /** 把 X11 的输入焦点拿走或还回来，窗口会像切到别的程序那样真的失焦。 */
  focus(target) {
    return new Promise((resolve, reject) => {
      const socket = net.connect(this.socket);
      const hello = Buffer.alloc(12);
      hello.write('l', 0);
      hello.writeUInt16LE(11, 2);
      let greeted = false;
      let data = Buffer.alloc(0);
      socket.on('error', reject);
      socket.on('connect', () => socket.write(hello));
      socket.on('data', (chunk) => {
        data = Buffer.concat([data, chunk]);
        if (!greeted) {
          if (data.length < 8 || data.length < 8 + data.readUInt16LE(6) * 4) return;
          greeted = true;
          data = Buffer.alloc(0);
          if (target === undefined) return socket.write(Buffer.from([43, 0, 1, 0])); // 问现在焦点在哪
          const request = Buffer.alloc(16);
          request.writeUInt8(42, 0); // SetInputFocus
          request.writeUInt16LE(3, 2);
          request.writeUInt32LE(target, 4);
          socket.end(Buffer.concat([request.subarray(0, 12), Buffer.from([43, 0, 1, 0])]));
          return undefined;
        }
        if (data.length < 32) return undefined;
        const focus = data.readUInt32LE(8);
        socket.destroy();
        return resolve(focus);
      });
    });
  }

  /** Orca 退出后会留下自己的终端守护进程。凡是命令行或环境里写着我们这个独有目录的，才是这一份的。 */
  stragglers() {
    return fs.readdirSync('/proc').filter((pid) => /^\d+$/.test(pid) && Number(pid) !== process.pid).filter((pid) => {
      try { return ['cmdline', 'environ'].some((name) => fs.readFileSync(`/proc/${pid}/${name}`, 'latin1').includes(this.dir)); } catch { return false; }
    }).map(Number);
  }

  async close() {
    await this.stopOrca().catch(() => {});
    for (const signal of ['SIGTERM', 'SIGKILL']) {
      for (const pid of this.stragglers()) try { process.kill(pid, signal); } catch {}
      await until('余下的进程退出', () => !this.stragglers().length, { timeoutMs: 3000 }).catch(() => {});
    }
    this.screen?.kill('SIGTERM');
    execFileSync('chmod', ['-R', 'u+w', this.dir]); // 安装包是只读的，Orca 从里面抄出来的目录也带着只读，不放开删不掉
    fs.rmSync(this.dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
}

// 远端主机：在小实验室的目录里再起一份隔离的 Orca 服务端，桌面版经过一个小转发连它。
// 转发能加延迟、能断开再接上，只管自己这一条线，不碰系统的网络设置。
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { until } from './lab.mjs';

/** 一条慢线。rtt 是问一句的来回，毫秒。 */
export class Relay {
  #links = new Set();
  #server = null;
  #mode = 'open';
  opened = 0; // 一共接过几条连接

  constructor({ port, rtt = 0 }) { Object.assign(this, { target: port, rtt }); }

  async listen() {
    this.#server = net.createServer({ allowHalfOpen: true }, (near) => this.#carry(near));
    await new Promise((resolve, reject) => { this.#server.once('error', reject); this.#server.listen(this.port ?? 0, '127.0.0.1', resolve); });
    this.port = this.#server.address().port;
  }

  #carry(near) {
    if (this.#mode === 'cut') { near.destroy(); return; }
    this.opened += 1;
    const far = net.connect(this.target, '127.0.0.1');
    const link = { near, far };
    this.#links.add(link);
    // 真的网络上，接通本身就要一个来回；这里一接就通，把它补在第一段数据上。
    const ready = performance.now() + this.rtt * 1.5;
    for (const [from, to, first] of [[near, far, ready], [far, near, 0]]) {
      let due = first;
      let queue = Promise.resolve();
      const later = (act) => {
        due = Math.max(due, performance.now() + this.rtt / 2);
        const at = due;
        queue = queue.then(async () => {
          const left = at - performance.now();
          if (left > 0) await new Promise((resolve) => { setTimeout(resolve, left); });
          while (this.#mode === 'frozen' && this.#links.has(link)) await new Promise((resolve) => { setTimeout(resolve, 20); });
          if (!to.destroyed) act();
        });
      };
      from.on('data', (chunk) => later(() => to.write(chunk)));
      from.on('end', () => later(() => to.end()));
      from.on('error', () => this.#drop(link));
      from.on('close', () => later(() => this.#drop(link)));
    }
    near.setNoDelay(true);
    far.setNoDelay(true);
  }

  #drop(link) {
    this.#links.delete(link);
    link.near.destroy();
    link.far.destroy();
  }

  /** 断线：已经接着的全断掉，新来的不接。 */
  cut() { this.#mode = 'cut'; for (const link of [...this.#links]) this.#drop(link); }
  /** 断线的另一种：线还在，一个字都过不去。 */
  freeze() { this.#mode = 'frozen'; }
  mend() { this.#mode = 'open'; }
  get links() { return this.#links.size; }

  async close() {
    this.cut();
    await new Promise((resolve) => { this.#server ? this.#server.close(resolve) : resolve(); });
  }
}

async function freePort() {
  const probe = net.createServer();
  await new Promise((resolve, reject) => { probe.once('error', reject); probe.listen(0, '127.0.0.1', resolve); });
  const { port } = probe.address();
  await new Promise((resolve) => { probe.close(resolve); });
  return port;
}

/** 隔离的服务端。东西都在实验室自己的目录里，lab.close() 会按目录认出它的进程一起收掉。 */
export class RemoteHost {
  constructor({ lab, server, rtt }) { Object.assign(this, { lab, server, rtt }); }

  async start() {
    const { lab } = this;
    this.dir = path.join(lab.dir, 'remote');
    for (const name of ['.', 'home', 'config', 'data', 'cache', 'state', 'rt', 'tmp']) fs.mkdirSync(path.join(this.dir, name), { recursive: true, mode: 0o700 });
    // 环境从头写，不沿用外面的：外面那些 ORCA_ 开头的变量指着用户正在用的那份。
    const env = {
      PATH: `${path.join(lab.dir, 'bin')}:/usr/bin:/bin`, HOME: path.join(this.dir, 'home'), USER: 'tester', LANG: 'C.UTF-8', SHELL: '/bin/bash',
      XDG_CONFIG_HOME: path.join(this.dir, 'config'), XDG_DATA_HOME: path.join(this.dir, 'data'), XDG_CACHE_HOME: path.join(this.dir, 'cache'),
      XDG_STATE_HOME: path.join(this.dir, 'state'), XDG_RUNTIME_DIR: path.join(this.dir, 'rt'), TMPDIR: path.join(this.dir, 'tmp'), ORCA_TELEMETRY_DISABLED: '1',
    };
    const port = await freePort();
    this.relay = new Relay({ port, rtt: this.rtt });
    await this.relay.listen();
    const log = fs.openSync(path.join(this.dir, 'server.log'), 'a');
    this.child = spawn(this.server, ['serve', '--json', '--port', String(port), '--bind', '127.0.0.1', '--pairing-address', `ws://127.0.0.1:${this.relay.port}`], { env, cwd: env.HOME, stdio: ['ignore', 'pipe', log] });
    let text = '';
    this.child.stdout.on('data', (chunk) => { text += chunk; });
    const link = await until('服务端报出配对码', () => /orca:\/\/[^\s"]+/.exec(text)?.[0] ?? (this.child.exitCode !== null ? Promise.reject(new Error(`服务端退出了 ${this.child.exitCode}：${text.slice(-300)}`)) : null), { timeoutMs: 60_000, everyMs: 200 });
    this.link = link;
    return this;
  }

  /** 和桌面版配对，等它连上。 */
  async pair(name = '云服务器') {
    const reply = await this.lab.eval(`window.api.runtimeEnvironments.verifyAndAddFromPairingCode({ name: ${JSON.stringify(name)}, pairingCode: ${JSON.stringify(this.link)}, allowLoopback: true })`);
    if (!reply?.ok) throw new Error(`没配上对：${reply?.message ?? JSON.stringify(reply)}`);
    this.id = reply.environment.id;
    await this.online();
  }

  online(timeoutMs = 40_000) {
    return until('远端主机连着', () => this.lab.eval(`window.api.runtimeEnvironments.getStatusSnapshots().then((list) => list.some((item) => item.environmentId === ${JSON.stringify(this.id)} && item.verification === 'verified' && item.transport === 'ready'))`), { timeoutMs, everyMs: 200 });
  }

  /** 在这台主机上问一句。 */
  async call(method, params = {}) {
    const reply = await this.lab.eval(`window.api.runtimeEnvironments.call(${JSON.stringify({ selector: this.id, method, params, timeoutMs: 15_000 })})`);
    if (reply?.ok === false) throw new Error(`${method}：${reply.error?.message ?? reply.error?.code}`);
    return reply?.result ?? reply;
  }

  /** 加一个文件夹当工作区，返回它的编号。 */
  async folder(name) {
    const dir = path.join(this.dir, 'home', name);
    fs.mkdirSync(dir, { recursive: true });
    await this.call('repo.add', { path: dir, kind: 'folder' });
    const { worktrees } = await this.call('worktree.ps', { limit: 50 });
    return worktrees.find((tree) => tree.worktreeId.endsWith(name)).worktreeId;
  }

  async close() {
    await this.relay?.close();
    if (this.child && this.child.exitCode === null && !this.child.signalCode) {
      const gone = new Promise((resolve) => { this.child.once('exit', resolve); });
      this.child.kill('SIGTERM');
      const timer = setTimeout(() => this.child.kill('SIGKILL'), 8000);
      await gone;
      clearTimeout(timer);
    }
  }
}

// 后台和命令行之间的小通道。能占住这个地址的就是唯一在跑的后台；
// 停后台也走它，不靠进程号，不会误停别的程序。
import fs from 'node:fs';
import net from 'node:net';

const isPipe = (address) => address.startsWith('\\\\.\\pipe\\');

/** 后台在跑，可是权限比这个窗口高，连不上。说清楚怎么回事、怎么办，原始报错留给日志。 */
const tooHigh = (address, cause) => new Error(isPipe(address)
  ? '后台是带着管理员权限起的，普通窗口管不到它。二选一：右键终端选“以管理员身份运行”，在里面再跑一次 node cli.mjs install，它会换成普通权限的后台；或者重启电脑，开机后自己就好了'
  : `没有权限连上后台：它是别的用户起的，用那个用户来跑这条命令（${address}）`, { cause });

export function askDaemon(address, message, { timeoutMs = 4000 } = {}) {
  return new Promise((resolve, reject) => {
    const socket = net.connect(address);
    let text = '';
    const timer = setTimeout(() => {
      socket.destroy();
      reject(new Error('后台没有回应'));
    }, timeoutMs);
    socket.setEncoding('utf8');
    socket.on('connect', () => socket.write(`${JSON.stringify(message)}\n`));
    socket.on('data', (chunk) => { text += chunk; });
    socket.on('error', (error) => {
      clearTimeout(timer);
      if (['ENOENT', 'ECONNREFUSED', 'ENOTSOCK'].includes(error.code)) resolve(null); // 没有后台在跑
      else reject(['EPERM', 'EACCES'].includes(error.code) ? tooHigh(address, error) : error);
    });
    socket.on('close', () => {
      clearTimeout(timer);
      if (!text) return resolve(null);
      try { resolve(JSON.parse(text)); } catch { reject(new Error('后台的回应看不懂')); }
    });
  });
}

/** 占住地址并开始接命令。已经有后台在跑就返回 null。 */
export async function serveControl(address, handle) {
  const server = net.createServer({ allowHalfOpen: true }, (socket) => {
    let text = '';
    socket.setEncoding('utf8');
    socket.on('error', () => {});
    socket.on('data', async (chunk) => {
      text += chunk;
      if (text.length > 64 * 1024) return socket.destroy();
      const end = text.indexOf('\n');
      if (end < 0) return;
      const line = text.slice(0, end);
      text = '';
      let reply;
      try { reply = await handle(JSON.parse(line)); } catch (error) { reply = { ok: false, reason: error.message }; }
      socket.end(JSON.stringify(reply ?? { ok: true }));
    });
  });
  const listen = () => new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(address, () => {
      server.off('error', reject);
      resolve();
    });
  });
  try {
    await listen();
  } catch (error) {
    if (error.code !== 'EADDRINUSE') throw error;
    if (await askDaemon(address, { cmd: 'status' }).catch(() => ({}))) return null;
    if (isPipe(address)) return null;
    fs.rmSync(address, { force: true }); // 上次没收尾留下的套接字文件，没人在听
    await listen();
  }
  if (!isPipe(address)) fs.chmodSync(address, 0o600);
  return server;
}

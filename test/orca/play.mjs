// 起一份隔离的 Orca 留着反复试：node test/orca/play.mjs --orca <可执行文件> [--extra 目录] [--server <服务端的 bin/orca-ide> [--rtt 280]] [--bare]
// --server 再起一份隔离的远端主机，和这份 Orca 配上对，中间隔着一条慢线。--bare 先不装我们的界面。
// 起好后打印一个本机网址，往里 POST 一段函数体就在这份 Orca 上跑，能用 lab、until、wait、far（远端主机），例如：
//   curl -s <网址> --data 'await lab.say("请批准，1 秒"); await wait(2000); await lab.shot("/某处/图.png")'
// Ctrl-C 或 kill 它自己的进程号就全部收走。改了 src/parts 或内核，跑一次 return lab.cli("install") 就换成新的。
import http from 'node:http';
import { setTimeout as wait } from 'node:timers/promises';
import { Lab, lockLab, until } from './lab.mjs';
import { RemoteHost } from './remote.mjs';

const arg = (name) => { const i = process.argv.indexOf(`--${name}`); return i < 0 ? null : process.argv[i + 1]; };
lockLab();
const lab = new Lab(arg('orca'));
const far = arg('server') ? new RemoteHost({ lab, server: arg('server'), rtt: Number(arg('rtt') ?? 280) }) : null;
const quit = async () => { await lab.cli('stop'); await far?.close(); await lab.close(); process.exit(0); };
for (const name of ['SIGINT', 'SIGTERM']) process.once(name, quit);
try {
  await lab.startScreen();
  await Promise.all([lab.startOrca(), far?.start()]);
  await lab.openChat();
  await far?.pair();
  if (!process.argv.includes('--bare')) console.log((await lab.cli('install', ...(arg('extra') ? ['--extra', arg('extra')] : []))).out);
} catch (error) {
  console.error(error.message);
  await quit();
}
const Run = Object.getPrototypeOf(async () => {}).constructor;
const server = http.createServer(async (request, response) => {
  let body = '';
  for await (const chunk of request) body += chunk;
  try {
    const value = await new Run('lab', 'until', 'wait', 'far', body)(lab, until, wait, far);
    response.end(`${typeof value === 'string' ? value : JSON.stringify(value, null, 1) ?? '好'}\n`);
  } catch (error) {
    response.statusCode = 500;
    response.end(`出错：${error.message}\n`);
  }
});
server.listen(0, '127.0.0.1', () => console.log(`起好了，进程号 ${process.pid}，目录 ${lab.dir}\nhttp://127.0.0.1:${server.address().port}/`));

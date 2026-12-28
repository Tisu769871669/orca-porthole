// Chrome 调试协议的最小客户端：一条连接管所有窗口，用 Node 自带的 WebSocket。
import { EventEmitter } from 'node:events';

export class CdpConnection extends EventEmitter {
  #socket;
  #nextId = 1;
  #waiting = new Map();
  closed = false;

  static open(url, { timeoutMs = 4000 } = {}) {
    return new Promise((resolve, reject) => {
      const socket = new WebSocket(url);
      const timer = setTimeout(() => {
        reject(new Error('连接调试端口超时'));
        socket.close();
      }, timeoutMs);
      socket.addEventListener('open', () => {
        clearTimeout(timer);
        resolve(new CdpConnection(socket));
      }, { once: true });
      socket.addEventListener('error', () => {
        clearTimeout(timer);
        reject(new Error('连不上调试端口'));
      }, { once: true });
    });
  }

  constructor(socket) {
    super();
    this.setMaxListeners(0);
    this.#socket = socket;
    socket.addEventListener('message', (event) => this.#receive(String(event.data)));
    socket.addEventListener('close', () => this.#end());
    socket.addEventListener('error', () => this.#end());
  }

  #receive(text) {
    let message;
    try { message = JSON.parse(text); } catch { return; }
    if (message.id) {
      const waiter = this.#waiting.get(message.id);
      if (!waiter) return;
      this.#waiting.delete(message.id);
      clearTimeout(waiter.timer);
      if (message.error) waiter.reject(new Error(message.error.message));
      else waiter.resolve(message.result);
      return;
    }
    // 事件名后面带会话号，只叫醒关心那个窗口的人。
    this.emit(message.sessionId ? `${message.method}#${message.sessionId}` : message.method, message.params);
  }

  #end() {
    if (this.closed) return;
    this.closed = true;
    for (const waiter of this.#waiting.values()) {
      clearTimeout(waiter.timer);
      waiter.reject(new Error('调试连接断了'));
    }
    this.#waiting.clear();
    this.emit('closed');
    this.removeAllListeners();
  }

  send(method, params = {}, { sessionId, timeoutMs = 8000 } = {}) {
    if (this.closed) return Promise.reject(new Error('调试连接断了'));
    const id = this.#nextId++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.#waiting.delete(id);
        reject(Object.assign(new Error(`${method} 超时`), { late: true })); // 只是没等到回话，那边可能早就做了
      }, timeoutMs);
      this.#waiting.set(id, { resolve, reject, timer });
      this.#socket.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }));
    });
  }

  close() {
    this.#socket.close();
    this.#end();
  }
}

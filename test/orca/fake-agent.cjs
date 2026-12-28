#!/usr/bin/node
// 测试用的假 agent：说 ACP 协议，不连任何网络，不用任何账号。按提示词里的字决定怎么表现。
const { createInterface } = require('node:readline');
const V = '0.70.0';
if (process.argv.includes('--version') || process.argv.includes('-v')) { console.log(V); process.exit(0); }
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const send = (f) => process.stdout.write(JSON.stringify({ jsonrpc: '2.0', ...f }) + '\n');
const pending = new Map(); let rid = 1000, n = 0, cancel = () => {}; let used = 0;
const ask = (method, params) => new Promise((r) => { const id = rid++; pending.set(id, r); send({ id, method, params }); });
// 能选的模型，每个有几档强度各不相同；名字借真的，好试“哪家的”和“剩多少额度”。
const LEVELS = { low: 'Low', medium: 'Medium', high: 'High', xhigh: 'Extra high', max: 'Max' };
const MODELS = { 'fake-pro': ['Fake Pro', ['low', 'medium', 'high']], 'fake-flash': ['Fake Flash', []], 'gemini-4-neon': ['Gemini 4 Neon', ['low', 'high']], 'claude-opus-5-6': ['Opus 5.6', Object.keys(LEVELS)], 'gpt-6-mini': ['GPT-6 mini', ['low', 'medium']] };
let model = 'fake-pro'; let effort = 'medium';
const select = (id, name, category, currentValue, options) => ({ id, name, category, type: 'select', currentValue, options });
const config = () => {
  const levels = MODELS[model][1]; if (!levels.includes(effort)) effort = levels[1] ?? levels[0] ?? null;
  return [select('model', 'Model', 'model', model, Object.entries(MODELS).map(([value, [name]]) => ({ value, name }))),
    ...(levels.length ? [select('effort', 'Effort', 'thought_level', effort, levels.map((value) => ({ value, name: LEVELS[value] })))] : [])];
};
async function prompt(f) {
  const sessionId = f.params.sessionId; const text = f.params.prompt.map((p) => p.text || '').join('');
  const up = (update) => send({ method: 'session/update', params: { sessionId, update } });
  let stopped = false; cancel = () => { stopped = true; };
  const secs = Number(/(\d+)\s*秒/.exec(text)?.[1] ?? 4);
  const thought = (t) => up({ sessionUpdate: 'agent_thought_chunk', content: { type: 'text', text: t } });
  const say = (t) => up({ sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: t } });
  thought('先想一想。'); 
  for (let i = 0; i < secs * 2 && !stopped && !text.includes('直接写'); i++) { await wait(500); thought('再想想。'); }
  if (text.includes('出错')) return send({ id: f.id, error: { code: 500, message: 'model overloaded (fake)' } });
  if (text.includes('批准') && !stopped) {
    const toolCallId = 'call_' + n++;
    up({ sessionUpdate: 'tool_call', toolCallId, title: 'pwd', kind: 'execute', status: 'pending', locations: [], rawInput: { command: 'pwd' } });
    const a = await ask('session/request_permission', { sessionId, toolCall: { toolCallId, title: 'pwd', kind: 'execute', status: 'pending', locations: [], rawInput: { command: 'pwd' } },
      options: [{ optionId: 'once', kind: 'allow_once', name: 'Allow once' }, { optionId: 'reject', kind: 'reject_once', name: 'Reject' }] });
    up({ sessionUpdate: 'tool_call_update', toolCallId, status: 'completed', content: [{ type: 'content', content: { type: 'text', text: '/tmp' } }] });
  }
  let out = 0;
  for (let i = 0; i < secs * 10 && !stopped; i++) { say('这是第 ' + (i + 1) + ' 小段输出，用来看出字的速度。'); out += 14; await wait(100); }
  if (text.includes('写完再想')) for (let i = 0; i < 16 && !stopped; i++) { thought('再想想。'); await wait(500); }
  used += 21000 + out;
  up({ sessionUpdate: 'usage_update', used, size: 200000 });
  send({ id: f.id, result: { stopReason: stopped ? 'cancelled' : 'end_turn', usage: { inputTokens: 3000, cachedReadTokens: 18000, cachedWriteTokens: 0, outputTokens: out, thoughtTokens: 60, totalTokens: 21060 + out } } });
}
createInterface({ input: process.stdin }).on('line', (line) => {
  let f; try { f = JSON.parse(line); } catch { return; }
  if (f.method === undefined) { pending.get(f.id)?.(f.result); pending.delete(f.id); return; }
  const reply = (result) => send({ id: f.id, result });
  switch (f.method) {
    case 'initialize': return reply({ protocolVersion: 1, agentCapabilities: { loadSession: true, promptCapabilities: { image: true } }, agentInfo: { name: 'gemini-cli', version: V }, authMethods: [] });
    case 'session/new': return reply({ sessionId: 'fake-' + process.pid + '-' + n++, modes: { currentModeId: 'default', availableModes: [{ id: 'default', name: 'Default' }, { id: 'yolo', name: 'YOLO' }] },
      configOptions: config() });
    case 'session/set_config_option': if (f.params.configId === 'model') model = f.params.value; else if (f.params.configId === 'effort') effort = f.params.value; return reply({ configOptions: config() });
    // 刚发出去就按停，Orca 会换个新进程用这一句把会话接回来。不带上能选什么，Orca 就不知道有几档强度了。
    case 'session/load': return reply({ configOptions: config() });
    case 'session/set_model': case 'session/set_mode': return reply({});
    case 'session/prompt': return void prompt(f);
    case 'session/cancel': return cancel();
    default: if (f.id !== undefined) send({ id: f.id, error: { code: -32601, message: 'Method not found' } });
  }
});
process.stdin.on('end', () => process.exit(0));

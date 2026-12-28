// 额度和 agent 都按这个写名字；没列的把代号首字母大写。
const NAMES = {
  claude: 'Claude', codex: 'Codex', gemini: 'Gemini', antigravity: 'Antigravity', 'opencode-go': 'OpenCode Go', opencode: 'OpenCode', kimi: 'Kimi',
  minimax: 'MiniMax', grok: 'Grok', cursor: 'Cursor', copilot: 'Copilot', zcode: 'Z Code', muse: 'Muse', deepseek: 'DeepSeek', 'mistral-vibe': 'Mistral Vibe',
};
// 网关里各家渠道的前缀。那边也有一家叫 claude，不是用户自己的 Claude 订阅，不能记到一起。
export const GATEWAY = 'magpie:';
/** 去掉网关的前缀，剩下是哪家。 */
export const bareOf = (id) => id.replace(GATEWAY, '');

export const nameOf = (id) => NAMES[id] ?? `${String(id).charAt(0).toUpperCase()}${String(id).slice(1)}`;

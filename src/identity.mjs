// 名字只在这里写一次。要改名就改下面两行，类名前缀、设置目录、开机启动项全都跟着变。
export const SLUG = 'porthole';
export const TITLE = { zh: '舷窗', en: 'Porthole' };

export const VERSION = '0.1.6';

// 以下都从 SLUG 推出来，不要在别处另写。
export const CSS_PREFIX = `--${SLUG}-`;
export const DOM_ATTR = `data-${SLUG}`;
export const PAGE_KEY = SLUG;                       // 页面里 Symbol.for(PAGE_KEY) 拿到内核
export const BINDING = `__${SLUG.replace(/[^a-z0-9]/gi, '_')}_send`; // 页面发给后台用的函数名
export const SCRIPT_SCHEME = SLUG;                  // 注入脚本在报错堆栈里的网址前缀
export const STARTUP_BASENAME = `${SLUG}-daemon`;   // 开机启动项的文件名（不含扩展名）

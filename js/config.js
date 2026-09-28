/**
 * config.js — 全局配置
 * 管理后端地址、轮询间隔、重建超时、鉴权开关、本地兜底模型路径。
 * 所有配置持久化到 localStorage['recon.prefs']，在「设置」面板修改后立即生效。
 */

const PREFS_KEY = 'recon.prefs';

const DEFAULTS = {
  apiBase: 'http://127.0.0.1:8000',
  pollInterval: 2000,          // 轮询间隔 ms
  reconstructTimeout: 600000,  // 重建超时 ms（10 分钟）
  useAuth: false,              // 是否附加 Authorization 头
  localFallbackGlb: 'assets/models/mesh.glb', // 本地静态预览 GLB
};

function loadPrefs() {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (!raw) return { ...DEFAULTS };
    return { ...DEFAULTS, ...JSON.parse(raw) };
  } catch {
    return { ...DEFAULTS };
  }
}

/** 运行时可变配置对象；api/poll 等模块每次使用时读取最新值 */
export const prefs = loadPrefs();

/** 合并并持久化配置（传入部分字段即可） */
export function savePrefs(patch = {}) {
  Object.assign(prefs, patch);
  try { localStorage.setItem(PREFS_KEY, JSON.stringify(prefs)); } catch { /* 隐私模式/配额忽略 */ }
}

/** 还原默认配置 */
export function resetPrefs() {
  Object.assign(prefs, DEFAULTS);
  try { localStorage.setItem(PREFS_KEY, JSON.stringify(prefs)); } catch { /* ignore */ }
}

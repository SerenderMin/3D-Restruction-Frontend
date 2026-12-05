/**
 * config.js — 全局配置
 * 管理后端地址、轮询间隔、重建超时、鉴权开关、本地兜底模型路径。
 * 持久化优先级：Electron 磁盘 JSON（userData/prefs.json）→ 浏览器 localStorage['recon.prefs']。
 */

const PREFS_KEY = 'recon.prefs';

const DEFAULTS = {
  apiBase: 'http://127.0.0.1:8000',
  pollInterval: 2000,          // 轮询间隔 ms
  reconstructTimeout: 600000,  // 重建超时 ms（10 分钟）
  useAuth: false,              // 是否附加 Authorization 头
  localFallbackGlb: 'assets/models/mesh.glb', // 本地静态预览 GLB
  capture: {                  // 采集默认参数（「开始拍照」时作为请求体）
    poses: 30,                // 帧数
    interval: 1.0,            // 帧间隔（秒）
    width: 1280,              // 分辨率宽
    height: 720,              // 分辨率高
    quality: 90,              // JPEG 质量
  },
};

/** 浅合并顶层字段，capture 深合并以补齐缺失项 */
function mergePrefs(raw) {
  const out = { ...DEFAULTS, ...(raw || {}) };
  out.capture = { ...DEFAULTS.capture, ...((raw && raw.capture) || {}) };
  return out;
}

/** Electron 下同步读磁盘配置（preload 暴露），否则返回 null */
function readElectronPrefs() {
  try {
    if (typeof window !== 'undefined' && window.electronAPI && typeof window.electronAPI.getPrefsSync === 'function') {
      return window.electronAPI.getPrefsSync();
    }
  } catch { /* 回退 */ }
  return null;
}

function loadPrefs() {
  // 1) Electron：磁盘 JSON（同步、优先）
  const disk = readElectronPrefs();
  if (disk) return mergePrefs(disk);
  // 2) 浏览器：localStorage
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    return raw ? mergePrefs(JSON.parse(raw)) : mergePrefs(null);
  } catch {
    return mergePrefs(null);
  }
}

/** 运行时可变配置对象；api/poll 等模块每次使用时读取最新值 */
export const prefs = loadPrefs();

/** 写入 localStorage + Electron 磁盘（异步、不阻塞） */
function persistPrefs() {
  try { localStorage.setItem(PREFS_KEY, JSON.stringify(prefs)); } catch { /* 隐私模式/配额忽略 */ }
  try {
    if (typeof window !== 'undefined' && window.electronAPI && typeof window.electronAPI.setPrefs === 'function') {
      window.electronAPI.setPrefs(prefs);
    }
  } catch { /* ignore */ }
}

/** 合并并持久化配置（传入部分字段即可） */
export function savePrefs(patch = {}) {
  Object.assign(prefs, patch);
  persistPrefs();
}

/** 还原默认配置 */
export function resetPrefs() {
  Object.assign(prefs, mergePrefs(null));
  persistPrefs();
}

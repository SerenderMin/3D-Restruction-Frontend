/**
 * state.js — 全局状态 + 状态机 + 订阅
 * 不碰 DOM、不发请求，只维护状态并派发变更。
 *
 * 状态机：
 *   IDLE → HEALTH_CHECKING → READY
 *                              ↓
 *         UPLOADING → TRIGGERING → POLLING → MODEL_LOADING → DISPLAYED
 *              ↓            ↓          ↓            ↓
 *              └────────── FAILED ────┴────────────┘ → TIMEOUT
 */

export const PHASE = {
  IDLE: 'IDLE',
  HEALTH_CHECKING: 'HEALTH_CHECKING',
  READY: 'READY',
  UPLOADING: 'UPLOADING',
  TRIGGERING: 'TRIGGERING',
  POLLING: 'POLLING',
  MODEL_LOADING: 'MODEL_LOADING',
  DISPLAYED: 'DISPLAYED',
  PREVIEW: 'PREVIEW',
  FAILED: 'FAILED',
  TIMEOUT: 'TIMEOUT',
};

export const state = {
  phase: PHASE.IDLE,
  project_id: null,
  task_id: null,
  task_status: null,   // pending | running | success | failed
  error: null,
  result: null,        // 原始 result（可能是字符串）
  points: null,        // 解析后的点数
  images_used: null,   // 参与重建的图像数
  images: 0,           // 上传返回的图片数
  t0: 0,               // 触发重建时间戳（ms）
  progress: null,      // 任务进度 0-100（B 端可选字段）
  pointCloudName: null, // 本地导入的文件名（PREVIEW 阶段）
  previewKind: null,     // 本地导入类型：points | model（PREVIEW 阶段）
};

const listeners = new Set();

/** 切换 phase 并合并补丁，通知订阅者 */
export function setState(next, patch = {}) {
  Object.assign(state, patch);
  state.phase = next;
  for (const fn of listeners) fn(state);
}

/** 订阅状态变更，返回取消函数 */
export function onState(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** 重置为初始状态（定时器/文件/模型由 main.js 的 reset() 统一编排） */
export function resetState() {
  Object.assign(state, {
    phase: PHASE.READY,
    project_id: null,
    task_id: null,
    task_status: null,
    error: null,
    result: null,
    points: null,
    images_used: null,
    images: 0,
    t0: 0,
    progress: null,
    pointCloudName: null,
    previewKind: null,
  });
}

/**
 * poll.js — 任务轮询、超时、定时器清理
 * 不知道 UI / 模型，只负责以固定间隔查询任务状态并通过回调报告。
 *
 * 回调契约：
 *   startPolling({ onTick, onDone, onFail })
 *   onTick(task, elapsedMs)  — 每次轮询（pending / running 时）
 *   onDone(task)             — status === 'success'
 *   onFail({ type, message })— status === 'failed' 或超时
 */
import { prefs } from './config.js';
import * as api from './api.js';
import { state } from './state.js';

let pollTimer = null;
let timeoutTimer = null;

export function isPolling() {
  return pollTimer !== null;
}

export function startPolling({ onTick, onDone, onFail }) {
  stopPolling();
  const t0 = Date.now();

  pollTimer = setInterval(() => tick(t0, { onTick, onDone, onFail }), prefs.pollInterval);
  timeoutTimer = setTimeout(() => {
    stopPolling();
    if (onFail) onFail({ type: 'TIMEOUT', message: '重建超时，请稍后重试' });
  }, prefs.reconstructTimeout);

  // 立即查一次，避免首轮空等
  tick(t0, { onTick, onDone, onFail });
}

async function tick(t0, { onTick, onDone, onFail }) {
  if (!state.task_id) return;
  try {
    const task = await api.getTask(state.task_id);
    const elapsedMs = Date.now() - t0;
    if (onTick) onTick(task, elapsedMs);

    if (task.status === 'success') {
      stopPolling();
      if (onDone) onDone(task);
    } else if (task.status === 'failed') {
      stopPolling();
      if (onFail) onFail({ type: 'TASK_FAILED', message: task.error || '重建失败' });
    }
  } catch {
    /* 瞬时网络错误忽略，等下一轮 */
  }
}

export function stopPolling() {
  if (pollTimer) clearInterval(pollTimer);
  if (timeoutTimer) clearTimeout(timeoutTimer);
  pollTimer = null;
  timeoutTimer = null;
}

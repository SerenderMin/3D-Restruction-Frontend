/**
 * api.js — 封装所有后端接口
 * 严格对齐接口契约：
 *   GET  /api/health             → { status: "ok" }
 *   POST /api/upload             → FormData: files(多) + project_name(可选)
 *                                  返回 { project_id: int, images: int }
 *   POST /api/reconstruct        → FormData: project_id(int) → { task_id: int }
 *   GET  /api/task/{task_id}     → { status, error, result }
 *   GET  /api/model/{project_id} → GLB 文件流
 */
import { prefs } from './config.js';
import { authHeaders } from './auth.js';

function url(path) {
  return prefs.apiBase + path;
}

/** 非 2xx 时抛出带可读信息的 Error，2xx 时解析 JSON */
async function parseOrThrow(res, label) {
  if (!res.ok) {
    let detail = '';
    try {
      const body = await res.json();
      detail = body?.detail || body?.error || body?.message || '';
    } catch { /* 无 JSON 体 */ }
    throw new Error(`${label}：HTTP ${res.status}${detail ? ` — ${detail}` : ''}`);
  }
  return res.json();
}

/** 健康检查 */
export async function health() {
  const res = await fetch(url('/api/health'), { headers: authHeaders() });
  return parseOrThrow(res, '健康检查');
}

/** 上传多张图片，返回 { project_id, images } */
export async function uploadFiles(formData) {
  const res = await fetch(url('/api/upload'), {
    method: 'POST',
    body: formData,             // 字段名必须是 files
    headers: authHeaders(),     // 不手动设 Content-Type，交给浏览器带 boundary
  });
  return parseOrThrow(res, '上传');
}

/** 触发重建，返回 { task_id } */
export async function reconstruct(projectId) {
  const fd = new FormData();
  fd.append('project_id', String(projectId)); // 必须逐个 append，不能塞对象
  const res = await fetch(url('/api/reconstruct'), {
    method: 'POST',
    body: fd,
    headers: authHeaders(),
  });
  return parseOrThrow(res, '触发重建');
}

/** 查询任务状态 */
export async function getTask(taskId) {
  const res = await fetch(url(`/api/task/${taskId}`), { headers: authHeaders() });
  return parseOrThrow(res, '查询任务');
}

/** GLB 模型地址（供 GLTFLoader 直接加载） */
export function modelUrl(projectId) {
  return url(`/api/model/${projectId}`);
}

/**
 * capture.js — 采集服务与拍照流程编排（不触碰 DOM）
 * 只负责：查询/启动采集服务、开始拍照、每秒轮询采集状态、错误映射；
 * 状态变化通过回调报告给 main.js，由 ui.js 统一渲染。
 *
 * 回调契约：
 *   onCaptureState(snap)   — 每次状态变化，snap 为可渲染快照
 *   onCaptureComplete({ project_id, total, coverUrl, job_id }) — 拍照成功
 *
 * 铁律：采集成功不触发重建、不上传、不创建 task。
 */
import { prefs } from './config.js';
import * as api from './api.js';

const POLL_MS = 1000;

const capture = {
  service: { running: false, port: null, device: null }, // device: { id, ip, online }
  checking: false,
  starting: false,
  job: null,          // { job_id, project_id, total, frames, state, elapsed, error }
  coverUrl: null,
  error: null,        // 面板级错误提示（含「下一步怎么做」）
  lastSuccess: null,  // 最近一次拍照成功结果，供「查看这组照片」复用
};

let stateCb = null;
let completeCb = null;
let pollTimer = null;

export function onCaptureState(cb) { stateCb = cb; }
export function onCaptureComplete(cb) { completeCb = cb; }

export function snapshot() {
  return {
    service: capture.service,
    checking: capture.checking,
    starting: capture.starting,
    job: capture.job,
    coverUrl: capture.coverUrl,
    error: capture.error,
    lastSuccess: capture.lastSuccess,
    serviceRunning: !!(capture.service && capture.service.running),
    deviceOnline: !!(capture.service && capture.service.device && capture.service.device.online),
    poses: prefs.capture.poses,
  };
}

function emit() { if (stateCb) stateCb(snapshot()); }

/** 查询采集服务状态（页面加载 / 启动后调用） */
export async function refreshService() {
  capture.checking = true;
  capture.error = null;
  emit();
  try {
    const s = await api.getCaptureServiceStatus();
    capture.service = { running: !!s.running, port: s.port ?? null, device: s.device ?? null };
  } catch (e) {
    capture.service = { running: false, port: null, device: null };
    capture.error = mapServiceError(e);
  } finally {
    capture.checking = false;
    emit();
  }
}

/** 启动采集服务（幂等，后端保证不重复起 9000） */
export async function startService() {
  capture.starting = true;
  capture.error = null;
  emit();
  try {
    await api.startCaptureService();
    await refreshService();
    if (!capture.service.running) {
      capture.error = '采集服务仍未就绪：请确认后端 9000 端口监听正常后重试。';
      emit();
    }
  } catch (e) {
    capture.service = { running: false, port: null, device: null };
    capture.error = mapServiceError(e);
  } finally {
    capture.starting = false;
    emit();
  }
}

/** 开始拍照 */
export async function startCapture() {
  if (!capture.service.running) {
    capture.error = '采集服务未启动：请先点击「启动采集服务」，确认服务运行后再拍照。';
    emit();
    return;
  }
  capture.error = null;
  try {
    const res = await api.startCapture({ ...prefs.capture });
    capture.job = {
      job_id: res.job_id,
      project_id: res.project_id,
      total: res.total || prefs.capture.poses,
      frames: 0,
      state: 'capturing',
      elapsed: 0,
      error: null,
    };
    capture.coverUrl = null;
    emit();
    beginPoll();
  } catch (e) {
    capture.error = mapCaptureError(e);
    emit();
  }
}

/** 停止采集（可选；接口保留，固定 30 帧任务可不常显） */
export function stopCapture() {
  const job = capture.job;
  if (job && job.job_id) api.stopCapture(job.job_id).catch(() => {});
  stopPoll();
  if (job && (job.state === 'capturing' || job.state === 'finalizing')) {
    job.state = 'idle';
    capture.error = '已手动停止采集，可重新开始拍照。';
    emit();
  }
}

function beginPoll() { stopPoll(); pollTimer = setInterval(pollTick, POLL_MS); pollTick(); }
function stopPoll() { if (pollTimer) clearInterval(pollTimer); pollTimer = null; }

async function pollTick() {
  const job = capture.job;
  if (!job || !job.job_id) { stopPoll(); return; }
  try {
    const s = await api.getCaptureStatus(job.job_id);
    job.state = s.state;
    job.frames = s.frames ?? job.frames;
    job.total = s.total ?? job.total;
    job.project_id = s.project_id ?? job.project_id;
    job.elapsed = s.elapsed ?? job.elapsed;
    job.error = s.error ?? null;
    capture.coverUrl = api.captureLatestUrl(job.job_id);

    if (s.state === 'success') {
      stopPoll();
      capture.error = null;
      capture.lastSuccess = {
        project_id: job.project_id, total: job.total,
        coverUrl: capture.coverUrl, job_id: job.job_id,
      };
      emit();
      if (completeCb) completeCb(capture.lastSuccess);
      return;
    }
    if (s.state === 'failed') {
      stopPoll();
      capture.error = mapCaptureError({ message: s.error || '采集失败' });
      emit();
      return;
    }
    emit();
  } catch (e) {
    capture.error = mapCaptureError(e);
    emit();
  }
}

/** 清空当前采集进度（不含 lastSuccess；供重置时释放轮询） */
export function resetCapture() {
  stopPoll();
  capture.job = null;
  capture.coverUrl = null;
  capture.error = null;
  emit();
}

/* ----------------------------- 错误映射：给可执行的下一步 ----------------------------- */

function mapServiceError(e) {
  if (e && e.status === 401) return '需要登录：请先在右下角登录后再使用采集服务。';
  return '采集服务未启动：请运行后端并确认 8000 / 9000 端口后重试。';
}

function mapCaptureError(e) {
  const detail = (e && e.message) ? `（${e.message}）` : '';
  if (e && e.status === 409) return `相机被占用：请关闭其它占用摄像头的程序后重试${detail}。`;
  if (e && e.status === 400) return `采集参数有误：请检查 poses / interval / 分辨率${detail}。`;
  if (e && e.status === 404) return `采集接口不存在：请确认后端已部署采集接口${detail}。`;
  if (e && e.status === 500) return `采集服务内部错误：请查看后端日志后重试${detail}。`;
  return `采集失败：请稍后重试${detail}。`;
}

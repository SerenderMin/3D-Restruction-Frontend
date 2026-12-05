/**
 * connect.js — 连接控制台
 * 复用 config.js / api.js / capture.js，不复用 ui.js（ui.js 依赖 index 专属 DOM）。
 * 通过 capture.onCaptureState 订阅采集状态并自绘本页 DOM。
 */
import { prefs, savePrefs } from './config.js';
import * as api from './api.js';
import * as capture from './capture.js';

const $ = (id) => document.getElementById(id);
const COVER_PLACEHOLDER = 'assets/images/icons-image.gif';

const els = {
  apiBase: $('api-base'),
  save: $('btn-save'),
  test: $('btn-test'),
  scan: $('btn-scan'),
  healthChip: $('health-chip'),
  healthOut: $('health-out'),
  scanOut: $('scan-out'),
  svcPort: $('svc-port'),
  svcState: $('svc-state'),
  svcDeviceId: $('svc-device-id'),
  svcDeviceIp: $('svc-device-ip'),
  svcDeviceOnline: $('svc-device-online'),
  svcStart: $('btn-svc-start'),
  svcRefresh: $('btn-svc-refresh'),
  svcChip: $('svc-chip'),
  svcOut: $('svc-out'),
  jobState: $('job-state'),
  capPoses: $('cap-poses'),
  capInterval: $('cap-interval'),
  capWidth: $('cap-width'),
  capHeight: $('cap-height'),
  capQuality: $('cap-quality'),
  capStart: $('btn-cap-start'),
  capStop: $('btn-cap-stop'),
  capProgress: $('cap-progress'),
  capFill: $('cap-fill'),
  capMeta: $('cap-meta'),
  capCover: $('cap-cover'),
  capResult: $('cap-result'),
};

function setChip(el, kind, text) {
  el.className = 'chip' + (kind ? ' ' + kind : '');
  const t = el.querySelector('.chip-t');
  if (t) t.textContent = text;
}

function setCover(img, url) {
  const ph = !url;
  const target = url || COVER_PLACEHOLDER;
  if (img.dataset.src === target && img.classList.contains('ph') === ph) return;
  img.dataset.src = target;
  img.src = target;
  img.classList.toggle('ph', ph);
}

/* ----------------------------- 后端连接 ----------------------------- */

async function testHealth() {
  setChip(els.healthChip, 'warn', '检测中…');
  els.healthOut.hidden = true;
  const t0 = performance.now();
  try {
    const data = await api.health();
    const ms = Math.round(performance.now() - t0);
    setChip(els.healthChip, 'ok', `在线 · ${ms}ms`);
    els.healthOut.hidden = false;
    els.healthOut.textContent = JSON.stringify(data, null, 2);
  } catch (e) {
    const ms = Math.round(performance.now() - t0);
    setChip(els.healthChip, 'err', `离线 · ${ms}ms`);
    els.healthOut.hidden = false;
    els.healthOut.textContent = (e && e.message) || String(e);
  }
}

function renderScan(list) {
  els.scanOut.innerHTML = '';
  const ul = document.createElement('ul');
  ul.className = 'scan-list';
  for (const item of list) {
    const li = document.createElement('li');
    const chip = document.createElement('span');
    chip.className = 'chip ' + (item.ok ? 'ok' : 'err');
    chip.innerHTML = '<i class="dot"></i><span class="chip-t">' + (item.ok ? '在线' : '离线') + '</span>';
    const url = document.createElement('span');
    url.className = 'scan-url';
    url.textContent = item.url + (item.status ? ' · HTTP ' + item.status : '') + ' · ' + item.ms + 'ms';
    const use = document.createElement('button');
    use.className = 'btn btn-ghost';
    use.textContent = '使用';
    use.addEventListener('click', () => { els.apiBase.value = item.url; });
    li.append(chip, url, use);
    ul.appendChild(li);
  }
  els.scanOut.appendChild(ul);
}

async function scanBackends() {
  els.scanOut.innerHTML = '';
  const custom = els.apiBase.value.trim();
  if (window.electronAPI && typeof window.electronAPI.scanBackend === 'function') {
    els.scanOut.innerHTML = '<p class="hint">扫描中…</p>';
    const list = await window.electronAPI.scanBackend([custom]);
    renderScan(list);
  } else {
    // 浏览器模式：跨域扫描受限，直接测当前地址
    await testHealth();
    els.scanOut.innerHTML = '<p class="hint">浏览器模式：已测试当前地址（跨域扫描仅桌面端可用）。</p>';
  }
}

function saveBase() {
  const v = els.apiBase.value.trim().replace(/\/+$/, '');
  if (!v) { setChip(els.healthChip, 'err', '地址为空'); return; }
  savePrefs({ apiBase: v });
  setChip(els.healthChip, 'warn', '已保存');
}

/* ----------------------------- 采集服务 ----------------------------- */

function renderService(snap) {
  const svc = snap.service || {};
  const running = !!svc.running;
  els.svcPort.textContent = running && svc.port ? `端口 ${svc.port}` : '端口 —';
  els.svcState.textContent = running ? '运行中' : '未启动';
  const dev = svc.device || {};
  els.svcDeviceId.textContent = dev.id ?? '—';
  els.svcDeviceIp.textContent = dev.ip ?? '—';
  els.svcDeviceOnline.textContent = dev.online ? '在线' : '离线';
  els.svcStart.disabled = !!snap.starting || running;
  els.svcStart.textContent = snap.starting ? '启动中…' : (running ? '已启动' : '启动采集服务');
  setChip(els.svcChip, running ? 'ok' : 'err', running ? '服务在线' : '服务离线');
  els.svcOut.hidden = !snap.error;
  if (snap.error) els.svcOut.textContent = snap.error;
}

/* ----------------------------- 拍照 ----------------------------- */

function renderCapture(snap) {
  const job = snap.job;
  const active = !!(job && (job.state === 'capturing' || job.state === 'finalizing'));

  els.capStart.disabled = !snap.serviceRunning || !!active;
  els.capStop.disabled = !active;

  if (active) {
    const total = job.total || prefs.capture.poses;
    const frames = job.frames || 0;
    const pct = total ? Math.round((frames / total) * 100) : 0;
    els.jobState.textContent = job.state || '—';
    els.capProgress.hidden = false;
    els.capFill.style.width = pct + '%';
    els.capMeta.textContent = `已拍 ${frames}/${total} · 项目 ${job.project_id ?? '—'}`;
  } else if (job && job.state === 'success') {
    els.jobState.textContent = '已完成';
    els.capProgress.hidden = true;
    els.capFill.style.width = '0%';
    els.capMeta.textContent = `采集完成：${job.total} 张 · 项目 ${job.project_id ?? '—'}`;
  } else if (snap.lastSuccess) {
    els.jobState.textContent = '已完成';
    els.capProgress.hidden = true;
    els.capFill.style.width = '0%';
    els.capMeta.textContent = `上次采集：${snap.lastSuccess.total} 张 · 项目 ${snap.lastSuccess.project_id}`;
  } else {
    els.jobState.textContent = '未开始';
    els.capProgress.hidden = true;
    els.capFill.style.width = '0%';
    els.capMeta.textContent = '未开始';
  }

  const coverUrl = snap.coverUrl || (snap.lastSuccess && snap.lastSuccess.coverUrl) || null;
  setCover(els.capCover, coverUrl);
  els.capResult.textContent = snap.error || (snap.lastSuccess
    ? `项目 ${snap.lastSuccess.project_id} · ${snap.lastSuccess.total} 张`
    : '—');
}

/* ----------------------------- 参数 / 初始化 ----------------------------- */

function saveCaptureParams() {
  const num = (el, def) => { const v = parseFloat(el.value); return Number.isFinite(v) ? v : def; };
  savePrefs({
    capture: {
      poses: Math.max(1, Math.round(num(els.capPoses, prefs.capture.poses))),
      interval: Math.max(0.1, num(els.capInterval, prefs.capture.interval)),
      width: Math.max(1, Math.round(num(els.capWidth, prefs.capture.width))),
      height: Math.max(1, Math.round(num(els.capHeight, prefs.capture.height))),
      quality: Math.min(100, Math.max(1, Math.round(num(els.capQuality, prefs.capture.quality)))),
    },
  });
}

function loadForm() {
  els.apiBase.value = prefs.apiBase || '';
  const c = prefs.capture || {};
  els.capPoses.value = c.poses;
  els.capInterval.value = c.interval;
  els.capWidth.value = c.width;
  els.capHeight.value = c.height;
  els.capQuality.value = c.quality;
}

function bind() {
  els.save.addEventListener('click', saveBase);
  els.test.addEventListener('click', testHealth);
  els.scan.addEventListener('click', scanBackends);
  els.svcStart.addEventListener('click', () => capture.startService());
  els.svcRefresh.addEventListener('click', () => capture.refreshService());
  els.capStart.addEventListener('click', () => { saveCaptureParams(); capture.startCapture(); });
  els.capStop.addEventListener('click', () => capture.stopCapture());
}

function init() {
  loadForm();
  bind();
  capture.onCaptureState((snap) => { renderService(snap); renderCapture(snap); });
  els.capCover.addEventListener('error', () => {
    if (els.capCover.dataset.src !== COVER_PLACEHOLDER) setCover(els.capCover, null);
  });
  renderService(capture.snapshot());
  renderCapture(capture.snapshot());
  testHealth();
  capture.refreshService();
}

init();

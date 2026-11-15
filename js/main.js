/**
 * main.js — 总入口：初始化、事件绑定、编排「上传 → 触发 → 轮询 → 加载模型」流程
 * 负责把 state / api / upload / poll / viewer / ui 各模块串起来。
 */
import * as config from './config.js';
import * as auth from './auth.js';
import { state, setState, resetState, PHASE } from './state.js';
import * as api from './api.js';
import * as upload from './upload.js';
import * as poll from './poll.js';
import * as ui from './ui.js';
import * as viewer from './viewer.js';
import * as pointcloud from './pointcloud.js';
import * as capture from './capture.js';

let backendOk = false;
let frozenClockMs = null; // 完成后冻结的重建用时（毫秒）
let capturedGroup = null;  // 已采集组：{ project_id, total, coverUrl, selected }
const preview = { items: [], index: 0, sortable: false, title: '' };
let dragFrom = null;       // 预览页拖拽排序：拖拽起点索引

init();

async function init() {
  ui.initUI();
  ui.startClock(getClockMs); // 大时钟 = 重建计时；clock-date / clock-sm 仍为本地时间
  const canvas = document.getElementById('gl');
  viewer.initViewer(canvas);
  bindEvents();
  capture.onCaptureState(() => ui.renderCapture(capture.snapshot(), backendOk));
  capture.onCaptureComplete(onCaptured);
  ui.renderCapture(capture.snapshot(), backendOk); // 初始渲染采集面板
  await bootstrap();
}

/* ----------------------------- 快照与渲染 ----------------------------- */

function snapshot() {
  return {
    phase: state.phase,
    backendOk,
    project_id: state.project_id,
    task_id: state.task_id,
    images: state.images,
    task_status: state.task_status,
    error: state.error,
    points: state.points,
    images_used: state.images_used,
    progress: state.progress,
    elapsedMs: state.t0 ? Date.now() - state.t0 : 0,
    selectedCount: upload.count(),
    totalBytesStr: upload.formatBytes(upload.totalBytes()),
    pointCloudName: state.pointCloudName,
    previewKind: state.previewKind,
    hasModel: viewer.hasModel(),
    captureSelected: !!(capturedGroup && capturedGroup.selected),
    captureTotal: capturedGroup ? capturedGroup.total : null,
  };
}

function render() {
  ui.render(snapshot());
  ui.renderGallery(upload.snapshot(), upload.formatBytes(upload.totalBytes()));
  ui.renderCaptureGroup(capturedGroup, isBusyPhase());
  ui.renderAuth({ authed: !!auth.getToken(), name: auth.getUsername() });
}

function isBusyPhase() {
  return ['HEALTH_CHECKING', 'UPLOADING', 'TRIGGERING', 'POLLING', 'MODEL_LOADING'].includes(state.phase);
}

/** 大时钟的「重建计时」：空闲为 0，重建中实时递增，完成后冻结 */
function getClockMs() {
  if (!state.t0) return 0;
  if (frozenClockMs != null) return frozenClockMs;
  const ms = Date.now() - state.t0;
  if (state.phase === PHASE.DISPLAYED || state.phase === PHASE.FAILED || state.phase === PHASE.TIMEOUT) {
    frozenClockMs = ms;
  }
  return ms;
}

/* ----------------------------- 引导 ----------------------------- */

async function bootstrap() {
  poll.stopPolling();
  setState(PHASE.HEALTH_CHECKING);
  ui.setLoader('正在初始化', 10);
  render();
  try {
    ui.setLoader('正在检查后端', 40);
    const h = await api.health();
    if (h.status !== 'ok') throw new Error('后端状态异常');
    backendOk = true;
    ui.setLoader('连接就绪', 100);
    setState(PHASE.READY);
  } catch {
    backendOk = false;
    setState(PHASE.FAILED, { error: '后端未启动，请先运行 uvicorn' });
    ui.setLoader('后端未启动', 0);
    ui.toast('后端未启动，请先运行 uvicorn', 'err');
  }
  render();
  document.body.classList.add('ready');
  capture.refreshService(); // 拉采集服务状态（非阻塞；失败时面板显示离线）
}

/* ----------------------------- 主流程 ----------------------------- */

async function run() {
  const p = state.phase;
  if (p === PHASE.FAILED || p === PHASE.TIMEOUT) {
    if (!backendOk) return bootstrap(); // 后端未就绪 → 重新检查
    return reset();                      // 否则重新开始
  }
  if (p === PHASE.DISPLAYED) return;

  // 已采集组来源：照片已在服务器上，直接触发重建（唯一触发点仍是「开始重建」）
  if (capturedGroup && capturedGroup.selected) {
    return startReconstruct(capturedGroup.project_id, capturedGroup.total);
  }

  if (upload.count() < 1) { ui.toast('请先选择图片', 'warn'); return; }

  frozenClockMs = null; // 新一轮重建：清空冻结用时
  setState(PHASE.UPLOADING);
  render();
  try {
    const fd = upload.buildFormData(ui.$.projectName.value);
    const { project_id, images } = await api.uploadFiles(fd);
    return startReconstruct(project_id, images);
  } catch (e) {
    if (e.status === 401) {
      setState(PHASE.READY);
      render();
      ui.toast('请先登录', 'warn');
      ui.openOverlay(ui.$.login);
      return;
    }
    fail(e.message);
  }
}

/** 触发重建并进入轮询（本地上传与已采集组共用） */
async function startReconstruct(project_id, images) {
  frozenClockMs = null;
  setState(PHASE.TRIGGERING, { project_id, images });
  render();
  try {
    const { task_id } = await api.reconstruct(project_id);
    setState(PHASE.POLLING, {
      task_id, t0: Date.now(),
      task_status: 'pending', progress: null, error: null,
      points: null, images_used: null,
    });
    render();
    poll.startPolling({ onTick, onDone, onFail });
  } catch (e) {
    fail(e.message);
  }
}

function onTick(task) {
  const parsed = parseResult(task.result);
  setState(PHASE.POLLING, {
    task_status: task.status,
    error: task.error || null,
    result: task.result,
    progress: typeof task.progress === 'number' ? task.progress : null,
    points: parsed.points,
    images_used: parsed.images_used,
  });
  render();
}

function onDone(task) {
  const parsed = parseResult(task.result);
  setState(PHASE.MODEL_LOADING, {
    task_status: 'success',
    error: null,
    points: parsed.points,
    images_used: parsed.images_used,
  });
  render();
  loadModel();
}

function onFail({ type, message }) {
  if (type === 'TIMEOUT') {
    setState(PHASE.TIMEOUT, { error: message });
    ui.toast(message, 'warn');
  } else {
    setState(PHASE.FAILED, { error: message });
    ui.toast(`重建失败：${message}`, 'err');
  }
  render();
}

async function loadModel() {
  try {
    await viewer.loadModel(api.modelUrl(state.project_id));
    setState(PHASE.DISPLAYED);
    ui.toast('重建完成', 'ok');
  } catch {
    // 后端 GLB 失败 → 尝试本地兜底预览
    try {
      await viewer.loadModel(config.prefs.localFallbackGlb);
      setState(PHASE.DISPLAYED);
      ui.toast('后端模型加载失败，已切换本地示例模型', 'warn');
    } catch {
      fail('模型加载失败，请确认后端返回的是 GLB');
      return;
    }
  }
  render();
}

function fail(message) {
  setState(PHASE.FAILED, { error: message });
  ui.toast(message, 'err');
  render();
}

function reset() {
  poll.stopPolling();
  viewer.clearModel();
  upload.clearFiles();
  if (ui.$.projectName) ui.$.projectName.value = '';
  capturedGroup = null; // 清掉已采集组引用（服务器目录不动）
  resetState(); // phase → READY
  frozenClockMs = null;
  if (!backendOk) return bootstrap();
  render();
  ui.toast('已重置', 'ok');
}

/* ----------------------------- 结果容错解析 ----------------------------- */

function parseResult(s) {
  const out = { points: null, images_used: null };
  if (!s) return out;
  let obj = s;
  if (typeof s === 'string') {
    try {
      obj = JSON.parse(s);
    } catch {
      const num = (k) => {
        const m = s.match(new RegExp(`['"]${k}['"]\\s*:\\s*(\\d+)`));
        return m ? Number(m[1]) : null;
      };
      out.points = num('num_points');
      out.images_used = num('images_used');
      return out;
    }
  }
  if (obj && typeof obj === 'object') {
    out.points = obj.num_points ?? obj.points ?? null;
    out.images_used = obj.images_used ?? obj.images ?? null;
  }
  return out;
}

/* ----------------------------- 事件绑定 ----------------------------- */

function canPick() {
  return ['READY', 'DISPLAYED', 'PREVIEW', 'FAILED', 'TIMEOUT'].includes(state.phase);
}

function onFiles(fileList) {
  if (!fileList || !fileList.length) return;
  if (!canPick()) { ui.toast('当前不可选图', 'warn'); return; }
  const added = upload.addFiles(fileList);
  ui.$.fileInput.value = '';
  if (!added) { ui.toast('请选择图片文件', 'warn'); return; }
  // 本地选图后，本地来源生效，取消已采集组的选用（卡片保留，仍可切回）
  if (capturedGroup && capturedGroup.selected) {
    capturedGroup.selected = false;
    setState(PHASE.READY, { project_id: null, images: 0 });
  }
  render();
}

/** 本地导入点云：解析后直接展示，不经过后端 */
async function onPointCloudFile(file) {
  if (!file) return;
  if (!pointcloud.supports(file.name)) {
    ui.toast('不支持的格式，请选择 PLY / PCD / XYZ / TXT / CSV / GLB', 'warn');
    return;
  }
  try {
    const { object, kind, count } = await pointcloud.parse(file);
    poll.stopPolling();
    const patch = {
      pointCloudName: file.name, previewKind: kind, error: null,
      project_id: null, task_id: null, task_status: null, images: 0, progress: null,
    };
    if (kind === 'model') {
      viewer.showModel(object);
      patch.points = null;
      ui.toast(`已导入模型：${file.name}`, 'ok');
    } else {
      viewer.showPoints(object);
      patch.points = count;
      ui.toast(`已导入点云：${count.toLocaleString('en-US')} 点`, 'ok');
    }
    setState(PHASE.PREVIEW, patch);
  } catch (e) {
    ui.toast(`解析失败：${e.message || '未知错误'}`, 'err');
  }
  render();
}

function bindEvents() {
  const $ = ui.$;

  $.btnPick.addEventListener('click', () => $.fileInput.click());
  $.fileInput.addEventListener('change', (e) => onFiles(e.target.files));
  $.btnPointCloud.addEventListener('click', () => $.pcInput.click());
  $.pcInput.addEventListener('change', (e) => {
    const f = e.target.files && e.target.files[0];
    e.target.value = '';
    onPointCloudFile(f);
  });
  $.btnAccess.addEventListener('click', run);
  $.btnReset.addEventListener('click', reset);

  // 缩略图：点 ✕ 移除；点图本身打开完整预览
  $.galleryGrid.addEventListener('click', (e) => {
    const x = e.target.closest('.thumb-x');
    if (x) {
      upload.removeAt(Number(x.dataset.index));
      render();
      return;
    }
    const t = e.target.closest('.thumb');
    if (t) openPreview(localPreviewItems(), Number(t.dataset.index), true, '本地环拍图');
  });

  // 覆盖层
  $.btnSettings.addEventListener('click', () => { loadSettingsUI(); ui.openOverlay($.settings); });
  $.settingsClose.addEventListener('click', () => ui.closeOverlay($.settings));
  $.btnHelp.addEventListener('click', () => ui.openOverlay($.help));
  $.helpClose.addEventListener('click', () => ui.closeOverlay($.help));

  // 设置
  $.btnSavePrefs.addEventListener('click', saveSettings);
  $.btnResetPrefs.addEventListener('click', () => { config.resetPrefs(); loadSettingsUI(); });
  $.prefAuth.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    $.prefAuth.querySelectorAll('button').forEach((x) => x.classList.remove('on'));
    b.classList.add('on');
  });

  // 登录 / 鉴权
  $.btnLogin.addEventListener('click', onAuthAction);
  $.loginClose.addEventListener('click', () => ui.closeOverlay($.login));
  $.btnLoginSubmit.addEventListener('click', doLogin);
  $.btnRegister.addEventListener('click', doRegister);
  $.loginUser.addEventListener('keydown', (e) => { if (e.key === 'Enter') doLogin(); });
  $.loginPass.addEventListener('keydown', (e) => { if (e.key === 'Enter') doLogin(); });

  // 重新初始化（重新健康检查）
  $.btnReinit.addEventListener('click', () => bootstrap());

  // 拖拽上传
  window.addEventListener('dragover', (e) => e.preventDefault());
  window.addEventListener('drop', (e) => {
    e.preventDefault();
    if (e.dataTransfer && e.dataTransfer.files.length) onFiles(e.dataTransfer.files);
  });

  // 采集面板
  $.capServiceStart.addEventListener('click', () => capture.startService());
  $.capStart.addEventListener('click', () => capture.startCapture());
  $.capStop.addEventListener('click', () => capture.stopCapture());
  $.capView.addEventListener('click', onViewCaptureGroup);

  // 已采集组卡片
  $.capGroupUse.addEventListener('click', onUseCaptureGroup);
  $.capGroupDiscard.addEventListener('click', onDiscardCaptureGroup);
  $.capGroupCover.addEventListener('click', () => {
    if (capturedGroup) openPreview([{ url: capturedGroup.coverUrl, label: '已采集组封面' }], 0, false, '已采集组');
  });

  // 完整图片预览页
  $.galleryView.addEventListener('click', () => openPreview(localPreviewItems(), 0, true, '本地环拍图'));
  $.previewClose.addEventListener('click', closePreview);
  $.previewPrev.addEventListener('click', () => previewGo(-1));
  $.previewNext.addEventListener('click', () => previewGo(1));
  bindPreviewDrag();

  // 键盘快捷键
  document.addEventListener('keydown', onKeydown);
}

function onKeydown(e) {
  const tag = (e.target && e.target.tagName) || '';
  if (/INPUT|TEXTAREA|SELECT/.test(tag)) return;
  const k = e.key.toLowerCase();

  // 预览页打开时：← → 切换，ESC 关闭；吞掉其它快捷键，避免误触发重建/重置
  if (ui.$.preview.classList.contains('open')) {
    if (k === 'arrowleft') { e.preventDefault(); previewGo(-1); }
    else if (k === 'arrowright') { e.preventDefault(); previewGo(1); }
    else if (k === 'escape') { closePreview(); }
    return;
  }

  const kg = document.querySelector(`.kg[data-k="${k}"]`);
  if (kg) {
    kg.classList.add('hit');
    setTimeout(() => kg.classList.remove('hit'), 200);
  }

  if (k === 'enter') { e.preventDefault(); run(); }
  else if (k === 'o') { if (canPick()) ui.$.fileInput.click(); }
  else if (k === 'p') { if (canPick()) ui.$.pcInput.click(); }
  else if (k === 'r') { reset(); }
  else if (k === 'h') { ui.openOverlay(ui.$.help); }
  else if (k === 'escape') { ui.closeAllOverlays(); }
}

/* ----------------------------- 已采集组 ----------------------------- */

function onCaptured({ project_id, total, coverUrl }) {
  capturedGroup = { project_id, total, coverUrl, selected: false };
  render();
  ui.toast(`已采集 ${total} 张，可在左侧选择使用或放弃`, 'ok');
}

function onViewCaptureGroup() {
  const ls = capture.snapshot().lastSuccess;
  if (!ls) return;
  if (!capturedGroup || capturedGroup.project_id !== ls.project_id) {
    capturedGroup = { project_id: ls.project_id, total: ls.total, coverUrl: ls.coverUrl, selected: false };
  }
  render();
  if (ui.$.captureGroup) ui.$.captureGroup.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

function onUseCaptureGroup() {
  if (!capturedGroup || capturedGroup.selected) return;
  if (!['READY', 'FAILED', 'TIMEOUT'].includes(state.phase)) {
    ui.toast('当前状态不可选图，请稍后再试', 'warn');
    return;
  }
  capturedGroup.selected = true;
  setState(PHASE.READY, { project_id: capturedGroup.project_id, images: capturedGroup.total });
  render();
  ui.toast(`已选用采集组 project ${capturedGroup.project_id}，点击「开始重建」`, 'ok');
}

function onDiscardCaptureGroup() {
  if (!capturedGroup) return;
  if (isBusyPhase()) { ui.toast('重建进行中，无法放弃', 'warn'); return; }
  const wasSelected = capturedGroup.selected;
  capturedGroup = null;
  if (wasSelected) setState(PHASE.READY, { project_id: null, images: 0 });
  render();
  ui.toast('已放弃该采集组（服务器上的照片未删除）', 'ok');
}

/* ----------------------------- 完整图片预览页 ----------------------------- */

function localPreviewItems() {
  return upload.snapshot().map((it) => ({ url: it.url, label: `图片 ${it.index + 1}` }));
}

function openPreview(items, index, sortable, title) {
  if (!items || !items.length) return;
  preview.items = items.slice();
  preview.index = Math.max(0, Math.min(index || 0, items.length - 1));
  preview.sortable = !!sortable;
  preview.title = title || '图片预览';
  ui.openOverlay(ui.$.preview);
  renderPreview();
}

function closePreview() {
  ui.closeOverlay(ui.$.preview);
}

function renderPreview() {
  ui.renderPreview({ items: preview.items, index: preview.index, sortable: preview.sortable, title: preview.title });
}

function previewGo(delta) {
  const n = preview.items.length;
  if (!n) return;
  preview.index = (preview.index + delta + n) % n;
  renderPreview();
}

function bindPreviewDrag() {
  const strip = ui.$.previewStrip;

  strip.addEventListener('dragstart', (e) => {
    const t = e.target.closest('.pv-thumb');
    if (!t || !preview.sortable) return;
    dragFrom = Number(t.dataset.index);
    t.classList.add('dragging');
    if (e.dataTransfer) {
      e.dataTransfer.effectAllowed = 'move';
      try { e.dataTransfer.setData('text/plain', String(dragFrom)); } catch { /* ignore */ }
    }
  });

  strip.addEventListener('dragover', (e) => {
    if (!preview.sortable || dragFrom == null) return;
    e.preventDefault();
    if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
    const hit = hitThumb(e);
    strip.querySelectorAll('.pv-thumb').forEach((x) => x.classList.remove('drop-before', 'drop-after'));
    if (hit) hit.el.classList.add(hit.before ? 'drop-before' : 'drop-after');
  });

  strip.addEventListener('drop', (e) => {
    if (!preview.sortable || dragFrom == null) return;
    e.preventDefault();
    const from = dragFrom;
    const hit = hitThumb(e);
    cleanupDrag();
    if (!hit) return;
    const to = dropIndex(from, hit);
    if (to === from) return;
    upload.reorder(from, to);
    preview.items = localPreviewItems();
    preview.index = remapIndex(preview.index, from, to);
    render();        // 刷新左侧画廊顺序
    renderPreview();
  });

  strip.addEventListener('dragend', cleanupDrag);
}

/** 命中拖拽经过的缩略图：返回元素、索引、落在左半/右半（before=true 表示插入其前） */
function hitThumb(e) {
  const el = e.target.closest ? e.target.closest('.pv-thumb') : null;
  if (!el) return null;
  const r = el.getBoundingClientRect();
  return { el, index: Number(el.dataset.index), before: (e.clientX - r.left) < r.width / 2 };
}

/** 把「插入目标缩略图之前/之后」折算成重排后的最终落位（0..n-1） */
function dropIndex(from, hit) {
  let target = hit.before ? hit.index : hit.index + 1;
  if (from < target) target--;
  return target;
}

/** 重排后把旧索引映射到新索引 */
function remapIndex(idx, from, to) {
  if (idx === from) return to;
  if (from < to) { if (idx > from && idx <= to) return idx - 1; }
  else if (from > to) { if (idx >= to && idx < from) return idx + 1; }
  return idx;
}

function cleanupDrag() {
  dragFrom = null;
  ui.$.previewStrip.querySelectorAll('.pv-thumb').forEach((x) => x.classList.remove('dragging', 'drop-before', 'drop-after'));
}

/* ----------------------------- 设置面板 ----------------------------- */

function loadSettingsUI() {
  const $ = ui.$;
  $.prefApi.value = config.prefs.apiBase;
  $.prefPoll.value = config.prefs.pollInterval;
  $.prefTimeout.value = config.prefs.reconstructTimeout;
  $.prefLocal.value = config.prefs.localFallbackGlb;
  const on = config.prefs.useAuth ? '1' : '0';
  $.prefAuth.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.v === on));
}

function saveSettings() {
  const $ = ui.$;
  const oldApi = config.prefs.apiBase;
  config.savePrefs({
    apiBase: $.prefApi.value.trim() || 'http://127.0.0.1:8000',
    pollInterval: Math.max(500, Number($.prefPoll.value) || 2000),
    reconstructTimeout: Math.max(30000, Number($.prefTimeout.value) || 600000),
    localFallbackGlb: $.prefLocal.value.trim() || 'assets/models/mesh.glb',
    useAuth: $.prefAuth.querySelector('.on')?.dataset.v === '1',
  });
  ui.closeOverlay($.settings);
  ui.toast('设置已保存', 'ok');
  // 后端地址改变才重新做健康检查
  if (config.prefs.apiBase !== oldApi) bootstrap();
  else render();
}

/* ----------------------------- 鉴权：登录 / 注册 / 退出 ----------------------------- */

function onAuthAction() {
  if (auth.getToken()) return logout();
  ui.openOverlay(ui.$.login);
}

function logout() {
  auth.clearToken();
  auth.clearUsername();
  render();
  ui.toast('已退出登录', 'ok');
}

async function doLogin() {
  const u = ui.$.loginUser.value.trim();
  const p = ui.$.loginPass.value;
  if (!u || !p) { ui.toast('请输入用户名与密码', 'warn'); return; }
  setAuthBusy(true);
  try {
    const res = await api.login(u, p);
    auth.setToken(res.token);
    auth.setUsername(res.username || u);
    config.savePrefs({ useAuth: true });
    ui.$.loginPass.value = '';
    ui.closeOverlay(ui.$.login);
    ui.toast(`已登录：${res.username || u}`, 'ok');
  } catch (e) {
    ui.toast(e.message, 'err');
  } finally {
    setAuthBusy(false);
    render();
  }
}

async function doRegister() {
  const u = ui.$.loginUser.value.trim();
  const p = ui.$.loginPass.value;
  if (!u || !p) { ui.toast('请输入用户名与密码', 'warn'); return; }
  setAuthBusy(true);
  try {
    await api.register(u, p);
    const res = await api.login(u, p); // 注册成功后自动登录
    auth.setToken(res.token);
    auth.setUsername(res.username || u);
    config.savePrefs({ useAuth: true });
    ui.$.loginPass.value = '';
    ui.closeOverlay(ui.$.login);
    ui.toast(`注册并登录成功：${res.username || u}`, 'ok');
  } catch (e) {
    ui.toast(e.message, 'err');
  } finally {
    setAuthBusy(false);
    render();
  }
}

function setAuthBusy(busy) {
  if (ui.$.btnLoginSubmit) ui.$.btnLoginSubmit.disabled = busy;
  if (ui.$.btnRegister) ui.$.btnRegister.disabled = busy;
}

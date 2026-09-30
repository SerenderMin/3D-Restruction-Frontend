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

let backendOk = false;

init();

async function init() {
  ui.initUI();
  const canvas = document.getElementById('gl');
  viewer.initViewer(canvas);
  bindEvents();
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
  };
}

function render() {
  ui.render(snapshot());
  ui.renderGallery(upload.snapshot(), upload.formatBytes(upload.totalBytes()));
  ui.renderAuth({ authed: !!auth.getToken(), name: auth.getUsername() });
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
}

/* ----------------------------- 主流程 ----------------------------- */

async function run() {
  const p = state.phase;
  if (p === PHASE.FAILED || p === PHASE.TIMEOUT) {
    if (!backendOk) return bootstrap(); // 后端未就绪 → 重新检查
    return reset();                      // 否则重新开始
  }
  if (p === PHASE.DISPLAYED) return;
  if (upload.count() < 1) { ui.toast('请先选择图片', 'warn'); return; }

  setState(PHASE.UPLOADING);
  render();
  try {
    const fd = upload.buildFormData(ui.$.projectName.value);
    const { project_id, images } = await api.uploadFiles(fd);

    setState(PHASE.TRIGGERING, { project_id, images });
    render();

    const { task_id } = await api.reconstruct(project_id);
    setState(PHASE.POLLING, {
      task_id, t0: Date.now(),
      task_status: 'pending', progress: null, error: null,
      points: null, images_used: null,
    });
    render();
    poll.startPolling({ onTick, onDone, onFail });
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
  resetState(); // phase → READY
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
  if (!added) ui.toast('请选择图片文件', 'warn');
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

  // 缩略图移除（事件委托）
  $.galleryGrid.addEventListener('click', (e) => {
    const x = e.target.closest('.thumb-x');
    if (!x) return;
    upload.removeAt(Number(x.dataset.index));
    render();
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

  // 键盘快捷键
  document.addEventListener('keydown', onKeydown);
}

function onKeydown(e) {
  const tag = (e.target && e.target.tagName) || '';
  if (/INPUT|TEXTAREA|SELECT/.test(tag)) return;
  const k = e.key.toLowerCase();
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

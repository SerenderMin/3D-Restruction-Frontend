/**
 * ui.js — DOM 更新、状态文字、错误提示、按钮禁用、动效
 * 唯一触碰 DOM 的模块；通过 render(snap) 接收一份「快照」统一刷新界面。
 * 快照由 main.js 组装，字段：
 *   phase, backendOk, project_id, task_id, images, task_status, error,
 *   points, images_used, progress, elapsedMs, selectedCount, totalBytesStr, hasModel
 */

const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

const RISE = { duration: 300, easing: 'cubic-bezier(.16, 1, .3, 1)' };
const LEAVE = { duration: 150, easing: 'cubic-bezier(.4, 0, 1, 1)', fill: 'forwards' };

const $ = {};
let toastTimer = null;

/* ----------------------------- 基础工具 ----------------------------- */

function pad2(n) { return String(n).padStart(2, '0'); }

function formatClock(ms) {
  if (ms == null || ms < 0) return '--:--';
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${pad2(Math.floor(s / 60))}:${pad2(s % 60)}`;
}

function formatNum(n) {
  return Number(n).toLocaleString('en-US');
}

/* 采集封面占位图（assets 中的占位 gif；无封面或加载失败时兜底，灰度化统一风格） */
const COVER_PLACEHOLDER = 'assets/images/icons-image.gif';

function setCover(img, url) {
  const ph = !url;
  const target = url || COVER_PLACEHOLDER;
  if (img.dataset.src === target && img.classList.contains('ph') === ph) return;
  img.dataset.src = target;
  img.src = target;
  img.classList.toggle('ph', ph);
}

const WEEKS = ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'];
function formatDate(d) {
  return `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日${WEEKS[d.getDay()]}`;
}

/* ----------------------------- 动效 ----------------------------- */

/** 文字换向：旧文字上移淡出，新文字从下浮入 */
export function swapText(el, text) {
  if (!el) return;
  text = String(text);
  if (el.__t === text) return;
  const seed = el.__t === undefined;
  el.__t = text;
  if (seed || reduce) { el.textContent = text; return; }
  if (el.__leaving) { el.textContent = text; return; }
  el.__leaving = true;
  const out = el.animate(
    [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateY(-.5em)' }],
    LEAVE
  );
  clearTimeout(el.__swapT);
  el.__swapT = setTimeout(() => {
    el.__leaving = false;
    out.cancel();
    el.textContent = el.__t;
    el.animate(
      [{ opacity: 0, transform: 'translateY(.5em)' }, { opacity: 1, transform: 'none' }],
      RISE
    );
  }, LEAVE.duration);
}

/** 数字逐字滚动（巨型时钟） */
export function setRoll(el, text) {
  if (!el) return;
  text = String(text);
  if (el.__v === text) return;
  const seed = el.__v === undefined;
  el.__v = text;
  let cells = el.__cells;
  if (!cells) { el.textContent = ''; cells = el.__cells = []; }
  while (cells.length < text.length) {
    const c = document.createElement('span');
    c.className = 'od';
    c.append(document.createElement('b'), document.createElement('b'));
    el.append(c);
    cells.push(c);
  }
  const off = cells.length - text.length;
  for (let i = 0; i < cells.length; i++) {
    const ch = i < off ? '' : text[i - off];
    const c = cells[i];
    if (c.__c === ch) continue;
    const old = c.__c ?? '';
    c.__c = ch;
    c.lastElementChild.textContent = old;
    c.firstElementChild.textContent = ch;
    if (seed || reduce || !old || !ch) continue;
    c.lastElementChild.animate(
      [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateY(-.72em)' }],
      RISE
    );
    c.firstElementChild.animate(
      [{ opacity: 0, transform: 'translateY(.72em)' }, { opacity: 1, transform: 'none' }],
      RISE
    );
  }
}

/* ----------------------------- Toast ----------------------------- */

export function toast(msg, kind = 'err') {
  const t = $.toast;
  $.toastText.textContent = msg;
  t.dataset.kind = kind;
  t.hidden = false;
  requestAnimationFrame(() => t.classList.add('show'));
  clearTimeout(toastTimer);
  toastTimer = setTimeout(hideToast, 3200);
}

function hideToast() {
  $.toast.classList.remove('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { $.toast.hidden = true; }, 400);
}

/* ----------------------------- 时钟 ----------------------------- */

export function startClock(getBigClock) {
  const tick = () => {
    const d = new Date();
    // 大时钟 = 重建计时（由 getBigClock 提供 ms）；无来源时静置 00:00
    setRoll($.clockBig, formatClock(getBigClock ? getBigClock() : 0));
    $.clockDate.textContent = formatDate(d);
    $.clockSm.textContent = `${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`;
  };
  tick();
  setInterval(tick, 1000);
}

/* ----------------------------- 加载器 ----------------------------- */

export function setLoader(label, pct) {
  if ($.llbl) $.llbl.textContent = label;
  if ($.lpct) $.lpct.textContent = `${pct}%`;
  if ($.lbar) $.lbar.style.width = `${pct}%`;
}

/* ----------------------------- 初始化 ----------------------------- */

export function initUI() {
  const ids = [
    'clock-big', 'clock-date', 'clock-sm', 'user-name',
    'gallery', 'gallery-n', 'gallery-size', 'gallery-grid',
    'ws-index', 'ws-title', 'ws-card-title', 'ws-card-sub', 'ws-tc', 'ws-td',
    'progress-wrap', 'progress-pct', 'progress-fill', 'progress-stripe',
    'progress-stage', 'progress-eta',
    'project-name', 'btn-access', 'access-label',
    'spec-project', 'spec-task', 'spec-images', 'spec-status', 'spec-points', 'spec-time',
    'steps', 'btn-pick', 'btn-point-cloud', 'btn-reset', 'scene-state',
    'btn-help', 'btn-reinit', 'btn-settings', 'settings', 'settings-close',
    'help', 'help-close', 'toast', 'toast-text', 'toast-close',
    'file-input', 'pc-input', 'loader', 'lbar', 'llbl', 'lpct',
    'pref-api', 'pref-poll', 'pref-timeout', 'pref-auth', 'pref-local',
    'btn-save-prefs', 'btn-reset-prefs',
    'login', 'login-close', 'login-user', 'login-pass',
    'btn-login', 'btn-login-submit', 'btn-register', 'auth-status',
    'capture-panel', 'cap-state', 'cap-dot-service', 'cap-service',
    'cap-dot-device', 'cap-device', 'cap-dot-camera', 'cap-camera',
    'cap-service-start', 'cap-start', 'cap-stop', 'cap-progress', 'cap-fill',
    'cap-meta', 'cap-result', 'cap-cover', 'cap-result-n', 'cap-result-id',
    'cap-view', 'cap-error',
    'capture-group', 'cap-group-cover', 'cap-group-n', 'cap-group-pid',
    'cap-group-use', 'cap-group-discard', 'gallery-view',
    'preview', 'preview-close', 'preview-title', 'preview-count',
    'preview-main', 'preview-prev', 'preview-next', 'preview-strip', 'preview-hint',
  ];
  for (const id of ids) $[camel(id)] = document.getElementById(id);
  $.wsCard = document.querySelector('.ws-card');
  $.live = document.querySelector('.live');

  $.toastClose.addEventListener('click', hideToast);

  // 封面图加载失败 → 兜底占位图（避免破碎图片图标）
  [$.capCover, $.capGroupCover].forEach((img) => {
    if (!img) return;
    img.addEventListener('error', () => { if (img.dataset.src !== COVER_PLACEHOLDER) setCover(img, null); });
  });
}

function camel(id) {
  return id.replace(/-([a-z])/g, (_, c) => c.toUpperCase());
}

/** 覆盖层开关 */
export function openOverlay(el) { el.hidden = false; requestAnimationFrame(() => el.classList.add('open')); }
export function closeOverlay(el) { el.classList.remove('open'); }
export function closeAllOverlays() { closeOverlay($.settings); closeOverlay($.help); closeOverlay($.login); closeOverlay($.preview); }

/* ----------------------------- 主渲染 ----------------------------- */

const PHASE_LABEL = {
  IDLE: '待机', HEALTH_CHECKING: '连接中', READY: '就绪',
  UPLOADING: '上传中', TRIGGERING: '触发中', POLLING: '重建中',
  MODEL_LOADING: '加载中', DISPLAYED: '完成', PREVIEW: '点云预览', FAILED: '失败', TIMEOUT: '超时',
};

export function render(snap) {
  renderSteps(snap);
  renderWorkspace(snap);
  renderProgress(snap);
  renderSpec(snap);
  updateButtons(snap);
  $.sceneState.textContent = snap.hasModel ? '模型在线' : '3D 待机';
  $.live.classList.toggle('off', snap.backendOk === false);
}

/** 鉴权状态：HUD 身份名 / 登录·退出 按钮 / 登录面板状态行 */
export function renderAuth({ authed, name }) {
  if ($.userName) $.userName.textContent = authed ? name : 'RECON LAB';
  if ($.btnLogin) $.btnLogin.textContent = authed ? '退出登录' : '登录';
  if ($.authStatus) $.authStatus.textContent = authed ? `已登录 · ${name}` : '未登录';
}

/* ----------------------------- 工序带 ----------------------------- */

function stepStates(snap) {
  const p = snap.phase;
  if (p === 'PREVIEW') return ['off', 'off', 'off', 'off', 'done'];
  let cur = 1, kind = 'busy';
  switch (p) {
    case 'IDLE': case 'HEALTH_CHECKING': cur = 1; kind = 'busy'; break;
    case 'READY': cur = 2; kind = 'on'; break;
    case 'UPLOADING': cur = 3; kind = 'busy'; break;
    case 'TRIGGERING': case 'POLLING': cur = 4; kind = 'busy'; break;
    case 'MODEL_LOADING': cur = 5; kind = 'busy'; break;
    case 'DISPLAYED': cur = 5; kind = 'done'; break;
    case 'FAILED':
      if (snap.backendOk === false) { cur = 1; kind = 'err'; }
      else if (snap.points != null) { cur = 5; kind = 'err'; }
      else if (snap.task_id != null) { cur = 4; kind = 'err'; }
      else { cur = 3; kind = 'err'; }
      break;
    case 'TIMEOUT': cur = 4; kind = 'err'; break;
    default: cur = 1; kind = 'busy';
  }
  const arr = [];
  for (let i = 1; i <= 5; i++) {
    if (i < cur) arr.push('done');
    else if (i === cur) arr.push(kind);
    else arr.push('off');
  }
  return arr;
}

function renderSteps(snap) {
  const arr = stepStates(snap);
  $.steps.querySelectorAll('.step').forEach((el) => {
    const n = Number(el.dataset.step);
    const s = arr[n - 1];
    el.className = 'step' + (s && s !== 'off' ? ` ${s}` : '');
  });
}

/* ----------------------------- 工作区 ----------------------------- */

function renderWorkspace(snap) {
  const p = snap.phase;
  const busy = ['HEALTH_CHECKING', 'UPLOADING', 'TRIGGERING', 'POLLING', 'MODEL_LOADING'].includes(p);
  $.wsCard.classList.toggle('busy', busy);

  const mmss = snap.elapsedMs > 0 ? formatClock(snap.elapsedMs) : '00:00';
  $.wsTc.textContent = mmss;
  $.wsTd.textContent = p === 'DISPLAYED' ? mmss : '--:--';

  let title, card, sub, idx;
  switch (p) {
    case 'IDLE':
      title = '待上传'; card = '选择图片'; sub = '本地'; idx = '01 / 05'; break;
    case 'HEALTH_CHECKING':
      title = '正在连接'; card = '健康检查'; sub = 'GET /api/health'; idx = '01 / 05'; break;
    case 'READY':
      title = '就绪';
      if (snap.captureSelected) {
        card = `已采集 ${snap.captureTotal ?? 0} 张`;
        sub = '已采集组 · 直接重建';
      } else {
        card = snap.selectedCount > 0 ? `已选 ${snap.selectedCount} 张` : '请选择图片';
        sub = '上传并重建';
      }
      idx = '02 / 05'; break;
    case 'UPLOADING':
      title = '上传中'; card = '上传'; sub = 'POST /api/upload'; idx = '03 / 05'; break;
    case 'TRIGGERING':
      title = '触发重建'; card = '触发'; sub = 'POST /api/reconstruct'; idx = '04 / 05'; break;
    case 'POLLING':
      title = snap.task_status === 'pending' ? '待处理' : '重建中';
      card = '任务'; sub = `GET /api/task/${snap.task_id ?? ''}`; idx = '04 / 05'; break;
    case 'MODEL_LOADING':
      title = '模型加载中'; card = '下载 GLB'; sub = `GET /api/model/${snap.project_id ?? ''}`; idx = '05 / 05'; break;
    case 'DISPLAYED':
      title = '重建完成'; card = '已展示';
      sub = `${formatNum(snap.points ?? 0)} 点 · ${snap.images_used ?? snap.images ?? 0} 图`; idx = '05 / 05'; break;
    case 'FAILED':
      title = '重建失败'; card = snap.error || '未知错误'; sub = '重试'; idx = '— / 05'; break;
    case 'TIMEOUT':
      title = '重建超时'; card = '稍后重试'; sub = '—'; idx = '04 / 05'; break;
    case 'PREVIEW':
      if (snap.previewKind === 'model') {
        title = '模型预览'; card = snap.pointCloudName || '模型';
        sub = 'GLB · 本地导入'; idx = '05 / 05';
      } else {
        title = '点云预览'; card = snap.pointCloudName || '点云';
        sub = `${formatNum(snap.points ?? 0)} 点 · 本地导入`; idx = '05 / 05';
      }
      break;
    default:
      title = '待上传'; card = '选择图片'; sub = '本地'; idx = '01 / 05';
  }

  swapText($.wsTitle, title);
  swapText($.wsCardTitle, card);
  swapText($.wsCardSub, sub);
  $.wsIndex.textContent = idx;
}

/* ----------------------------- 进度条 ----------------------------- */

function renderProgress(snap) {
  const p = snap.phase;
  if (!['POLLING', 'MODEL_LOADING', 'DISPLAYED', 'FAILED', 'TIMEOUT'].includes(p)) {
    $.progressWrap.hidden = true;
    return;
  }
  $.progressWrap.hidden = false;

  const mmss = snap.elapsedMs > 0 ? formatClock(snap.elapsedMs) : '00:00';
  let mode, state, pct, stage;

  if (p === 'DISPLAYED') {
    mode = 'determinate'; state = 'ok'; pct = 100; stage = `完成 · ${mmss}`;
  } else if (p === 'FAILED') {
    mode = 'determinate'; state = 'err'; pct = 100; stage = '失败';
  } else if (p === 'TIMEOUT') {
    mode = 'determinate'; state = 'warn'; pct = 100; stage = '超时 · 请稍后重试';
  } else if (p === 'MODEL_LOADING') {
    mode = 'determinate'; state = 'busy'; pct = 95; stage = '下载模型';
  } else if (snap.task_status === 'pending') {
    mode = 'indeterminate'; state = 'busy'; pct = null; stage = '等待调度';
  } else if (snap.progress != null) {
    mode = 'determinate'; state = 'busy'; pct = Math.max(0, Math.min(100, snap.progress)); stage = `重建中 · ${mmss}`;
  } else {
    // 后端未返回进度：按已用时长做单调递增估算，封顶 95%，成功前不达 100%
    mode = 'determinate'; state = 'busy';
    pct = estimateProgress(snap.elapsedMs);
    stage = `重建中 · ${mmss}`;
  }

  $.progressWrap.dataset.mode = mode;
  $.progressWrap.dataset.state = state;
  $.progressFill.style.width = (pct ?? 0) + '%';
  $.progressPct.textContent = mode === 'indeterminate' ? '--' : `${pct}%`;
  $.progressStage.textContent = stage;
  $.progressEta.textContent = mode === 'indeterminate' ? '--:--' : mmss;
}

/** 时长估算进度：指数逼近 95%，开始增长快、之后趋缓，保证单调不回退 */
function estimateProgress(elapsedMs) {
  const t = Math.max(0, elapsedMs || 0);
  return Math.min(95, Math.round(95 * (1 - Math.exp(-t / 90000))));
}

/* ----------------------------- 规格表 ----------------------------- */

function renderSpec(snap) {
  $.specProject.textContent = snap.project_id ?? '—';
  $.specTask.textContent = snap.task_id ?? '—';
  const img = snap.images ?? snap.selectedCount;
  $.specImages.textContent = img ? String(img) : '—';
  $.specStatus.textContent = PHASE_LABEL[snap.phase] || snap.phase;
  $.specPoints.textContent = snap.points != null ? formatNum(snap.points) : '—';
  $.specTime.textContent = snap.elapsedMs > 0 ? formatClock(snap.elapsedMs) : '—';
}

/* ----------------------------- 按钮 ----------------------------- */

function updateButtons(snap) {
  const p = snap.phase;
  const locked = ['IDLE', 'HEALTH_CHECKING', 'UPLOADING', 'TRIGGERING', 'POLLING', 'MODEL_LOADING'].includes(p);

  $.btnPick.disabled = locked;
  $.btnPointCloud.disabled = locked;
  $.btnReset.disabled = p === 'IDLE' || p === 'HEALTH_CHECKING';

  const acc = $.btnAccess;
  const label = $.accessLabel;
  acc.classList.remove('done');
  if (p === 'READY') {
    acc.disabled = snap.selectedCount < 1 && !snap.captureSelected;
    swapText(label, snap.captureSelected ? '开始重建' : '上传并重建');
  } else if (p === 'DISPLAYED') {
    acc.disabled = true; acc.classList.add('done');
    swapText(label, '已展示 ✓');
  } else if (p === 'FAILED' || p === 'TIMEOUT') {
    acc.disabled = false;
    swapText(label, '重试');
  } else if (p === 'UPLOADING') { acc.disabled = true; swapText(label, '上传中…'); }
  else if (p === 'TRIGGERING') { acc.disabled = true; swapText(label, '触发中…'); }
  else if (p === 'POLLING') { acc.disabled = true; swapText(label, '重建中…'); }
  else if (p === 'MODEL_LOADING') { acc.disabled = true; swapText(label, '加载中…'); }
  else if (p === 'PREVIEW') { acc.disabled = true; swapText(label, '点云预览中'); }
  else { acc.disabled = true; swapText(label, '上传并重建'); }
}

/* ----------------------------- 缩略图 ----------------------------- */

export function renderGallery(list, totalBytesStr) {
  if ($.galleryView) $.galleryView.hidden = !list.length;
  if (!list.length) { $.gallery.hidden = true; return; }
  $.gallery.hidden = false;
  $.galleryGrid.innerHTML = '';
  const frag = document.createDocumentFragment();
  list.forEach(({ url, index }) => {
    const t = document.createElement('div');
    t.className = 'thumb';
    t.dataset.index = String(index);
    const img = document.createElement('img');
    img.src = url;
    img.alt = `图片 ${index + 1}`;
    const n = document.createElement('span');
    n.className = 'thumb-n';
    n.textContent = String(index + 1).padStart(3, '0');
    const x = document.createElement('button');
    x.className = 'thumb-x';
    x.dataset.index = String(index);
    x.title = '移除';
    x.textContent = '✕';
    t.append(img, n, x);
    frag.appendChild(t);
  });
  $.galleryGrid.appendChild(frag);
  $.galleryN.textContent = String(list.length);
  $.gallerySize.textContent = totalBytesStr;
}

/* ----------------------------- 采集面板 ----------------------------- */

function setDot(el, kind) {
  if (!el) return;
  el.className = 'dot' + (kind ? ` ${kind}` : '');
}

export function renderCapture(s, backendOk) {
  if (!s || !$.capState) return;

  // 顶部状态
  $.capState.textContent = s.serviceRunning ? '运行中' : '服务离线';
  $.capState.dataset.kind = s.serviceRunning ? 'ok' : 'err';

  // 三行状态：采集服务 / 香橙派 / 相机
  setDot($.capDotService, s.serviceRunning ? 'ok' : 'off');
  $.capService.textContent = s.serviceRunning ? '运行中' : '未启动';
  setDot($.capDotDevice, s.deviceOnline ? 'ok' : 'err');
  $.capDevice.textContent = s.deviceOnline ? `在线 ${s.service.device.ip || ''}`.trim() : '离线';
  const cameraReady = s.serviceRunning && s.deviceOnline;
  setDot($.capDotCamera, cameraReady ? 'ok' : 'off');
  $.capCamera.textContent = cameraReady ? '就绪' : '未知';

  const job = s.job;
  const capturing = job && (job.state === 'capturing' || job.state === 'finalizing');
  const busyService = s.checking || s.starting;

  // 按钮
  const backendDown = backendOk === false;
  $.capServiceStart.disabled = busyService || s.serviceRunning || backendDown;
  $.capServiceStart.textContent = backendDown ? '后端离线'
    : s.starting ? '启动中…' : (s.serviceRunning ? '服务已启动' : '启动采集服务');
  $.capStart.disabled = !s.serviceRunning || !!capturing || busyService || backendDown;
  $.capStart.textContent = `开始拍照（${s.poses ?? 30} 张）`;
  $.capStop.hidden = !capturing;

  // 拍照进度
  if (capturing) {
    $.capProgress.hidden = false;
    const total = job.total || 1;
    const pct = Math.min(100, Math.round((job.frames || 0) / total * 100));
    $.capFill.style.width = pct + '%';
    $.capMeta.textContent = `已拍 ${job.frames}/${job.total} · ${(job.elapsed ?? 0).toFixed(1)}s · 项目 ${job.project_id ?? '—'}`;
  } else {
    $.capProgress.hidden = true;
  }

  // 采集结果 + 「查看这组照片」（封面始终可见，无图时显示占位 gif）
  const ls = s.lastSuccess;
  $.capResult.hidden = false;
  setCover($.capCover, ls ? ls.coverUrl : null);
  $.capResultN.textContent = ls ? `已采集 ${ls.total} 张` : '尚未采集';
  $.capResultId.textContent = ls ? `项目 ${ls.project_id}` : '项目 —';
  $.capView.hidden = !ls;

  // 错误提示（留在卡片内，可照着做）
  if (s.error) {
    $.capError.hidden = false;
    $.capError.textContent = s.error;
  } else {
    $.capError.hidden = true;
  }
}

/* ----------------------------- 已采集组卡片 ----------------------------- */

export function renderCaptureGroup(group, busy = false) {
  if (!group) { $.captureGroup.hidden = true; return; }
  $.captureGroup.hidden = false;
  $.captureGroup.classList.toggle('selected', !!group.selected);
  $.captureGroup.classList.toggle('busy', !!busy);
  setCover($.capGroupCover, group.coverUrl);
  $.capGroupN.textContent = `${group.total} 张`;
  $.capGroupPid.textContent = `项目 ${group.project_id}`;
  $.capGroupUse.textContent = group.selected ? '已选用 ✓' : '使用这组照片';
  $.capGroupUse.disabled = !!group.selected || !!busy;
  $.capGroupDiscard.disabled = !!busy;
}

/* ----------------------------- 完整图片预览页 ----------------------------- */

export function renderPreview({ items, index, sortable, title }) {
  if (!items || !items.length) return;
  const i = Math.max(0, Math.min(index, items.length - 1));
  $.previewCount.textContent = `${i + 1} / ${items.length}`;
  $.previewTitle.textContent = title || '图片预览';
  const cur = items[i];
  $.previewMain.src = cur.url;
  $.previewMain.alt = cur.label || `图片 ${i + 1}`;

  $.previewStrip.innerHTML = '';
  const frag = document.createDocumentFragment();
  items.forEach((it, k) => {
    const t = document.createElement('div');
    t.className = 'pv-thumb' + (k === i ? ' on' : '');
    t.dataset.index = String(k);
    t.draggable = !!sortable;
    t.title = sortable ? '拖拽调整顺序' : (it.label || '');
    const img = document.createElement('img');
    img.src = it.url;
    img.alt = it.label || `图片 ${k + 1}`;
    img.draggable = false;
    const n = document.createElement('span');
    n.textContent = String(k + 1).padStart(2, '0');
    t.append(img, n);
    frag.appendChild(t);
  });
  $.previewStrip.appendChild(frag);
  $.previewHint.hidden = !sortable;
  $.previewPrev.disabled = items.length <= 1;
  $.previewNext.disabled = items.length <= 1;
}

/** 供 main.js 使用：把文件选择框 / 重置按钮之外的元素交给外部绑定 */
export { $ };

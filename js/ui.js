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

export function startClock() {
  const tick = () => {
    const d = new Date();
    setRoll($.clockBig, `${pad2(d.getHours())}:${pad2(d.getMinutes())}`);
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
    'clock-big', 'clock-date', 'clock-sm', 'user-name', 'done-n', 'total-n',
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
  ];
  for (const id of ids) $[camel(id)] = document.getElementById(id);
  $.wsCard = document.querySelector('.ws-card');
  $.live = document.querySelector('.live');
  $.taskList = document.getElementById('task-list');

  $.toastClose.addEventListener('click', hideToast);
}

function camel(id) {
  return id.replace(/-([a-z])/g, (_, c) => c.toUpperCase());
}

/** 覆盖层开关 */
export function openOverlay(el) { el.hidden = false; requestAnimationFrame(() => el.classList.add('open')); }
export function closeOverlay(el) { el.classList.remove('open'); }
export function closeAllOverlays() { closeOverlay($.settings); closeOverlay($.help); closeOverlay($.login); }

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
  renderChecklist(snap);
  updateButtons(snap);
  $.sceneState.textContent = snap.hasModel ? '模型在线' : '3D 待机';
  $.live.classList.toggle('off', snap.backendOk === false);
}

/** 鉴权状态：HUD 身份名 / LOGIN·LOGOUT 按钮 / 登录面板状态行 */
export function renderAuth({ authed, name }) {
  if ($.userName) $.userName.textContent = authed ? name : 'RECON LAB';
  if ($.btnLogin) $.btnLogin.textContent = authed ? 'LOGOUT' : 'LOGIN';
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
      card = snap.selectedCount > 0 ? `已选 ${snap.selectedCount} 张` : '请选择图片';
      sub = '上传并重建'; idx = '02 / 05'; break;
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

/* ----------------------------- 今日事项 ----------------------------- */

function renderChecklist(snap) {
  const done = {
    connect: snap.backendOk === true,
    pick: snap.selectedCount >= 1,
    model: snap.phase === 'DISPLAYED',
  };
  let n = 0;
  $.taskList.querySelectorAll('.task').forEach((li) => {
    const on = done[li.dataset.task];
    li.classList.toggle('done', on);
    if (on) n++;
  });
  $.doneN.textContent = String(n);
  $.totalN.textContent = '3';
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
    acc.disabled = snap.selectedCount < 1;
    swapText(label, '上传并重建');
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

/** 供 main.js 使用：把文件选择框 / 重置按钮之外的元素交给外部绑定 */
export { $ };

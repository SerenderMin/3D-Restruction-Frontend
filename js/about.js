/**
 * about.js — 帮助与关于
 * 复用 config.js / api.js 做版本信息与健康自检。
 */
import { prefs } from './config.js';
import * as api from './api.js';

const $ = (id) => document.getElementById(id);

function setChip(el, kind, text) {
  el.className = 'chip' + (kind ? ' ' + kind : '');
  const t = el.querySelector('.chip-t');
  if (t) t.textContent = text;
}

async function renderInfo() {
  if (window.electronAPI && typeof window.electronAPI.appInfo === 'function') {
    try {
      const info = await window.electronAPI.appInfo();
      $('about-ver').textContent = info.version || '—';
      $('about-mode').textContent = 'Electron 桌面';
      $('about-electron').textContent = info.electron || '—';
      $('about-chrome').textContent = info.chrome || '—';
      $('about-node').textContent = info.node || '—';
      $('about-userdata').textContent = info.userDataPath || '—';
    } catch { /* 忽略 */ }
  } else {
    $('about-mode').textContent = '浏览器模式';
    $('about-electron').textContent = '—';
    $('about-chrome').textContent = 'Chromium（浏览器内核）';
  }
}

async function check(label, fn) {
  const chip = $('about-chip');
  const out = $('about-out');
  setChip(chip, 'warn', '检测中…');
  out.hidden = false;
  out.textContent = `正在检测 ${label}…`;
  try {
    const data = await fn();
    setChip(chip, 'ok', '在线');
    out.textContent = JSON.stringify(data, null, 2);
  } catch (e) {
    setChip(chip, 'err', '离线 / 失败');
    out.textContent = (e && e.message) || String(e);
  }
}

function openExternal(url) {
  if (window.electronAPI && typeof window.electronAPI.openExternal === 'function') {
    window.electronAPI.openExternal(url);
  } else {
    window.open(url, '_blank', 'noopener');
  }
}

function bind() {
  $('about-test-backend').addEventListener('click', () => check('后端', () => api.health()));
  $('about-test-capture').addEventListener('click', () => check('采集服务', () => api.getCaptureServiceStatus()));
  $('about-open-backend').addEventListener('click', () => openExternal(prefs.apiBase));
  $('about-open-readme').addEventListener('click', () => openExternal('https://github.com/SerenderMin/3D-Restruction-Frontend'));
}

renderInfo();
bind();

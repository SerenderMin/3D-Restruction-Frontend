/**
 * electron/main.js — Electron 主进程
 * 内嵌零依赖静态服务器 serve 项目根（ES Module + import map 必须走 HTTP），
 * 提供白名单 IPC：配置读写 / 后端发现 / 应用信息 / 打开外链。
 */
const { app, BrowserWindow, ipcMain, Menu, shell } = require('electron');
const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.glb': 'model/gltf-binary',
  '.gltf': 'model/gltf+json',
  '.gif': 'image/gif',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.map': 'application/json; charset=utf-8',
};

let mainWindow = null;
let serverPort = 3000;

/* ----------------------------- 静态服务器 ----------------------------- */

function startServer(preferredPort) {
  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      try {
        const urlPath = decodeURIComponent((req.url || '/').split('?')[0]);
        let filePath = path.normalize(path.join(ROOT, urlPath));
        if (filePath !== ROOT && !filePath.startsWith(ROOT + path.sep)) {
          res.writeHead(403);
          res.end('Forbidden');
          return;
        }
        if (urlPath === '/' || urlPath === '') filePath = path.join(ROOT, 'index.html');
        fs.stat(filePath, (err, stat) => {
          if (err || !stat.isFile()) {
            res.writeHead(404);
            res.end('Not Found');
            return;
          }
          const ext = path.extname(filePath).toLowerCase();
          res.writeHead(200, {
            'Content-Type': MIME[ext] || 'application/octet-stream',
            'Content-Length': stat.size,
            'Cache-Control': 'no-store',
          });
          fs.createReadStream(filePath).pipe(res);
        });
      } catch {
        res.writeHead(500);
        res.end('Server Error');
      }
    });

    server.once('error', (err) => {
      if (err.code === 'EADDRINUSE' && preferredPort !== 0) {
        startServer(0).then(resolve).catch(reject);
      } else {
        reject(err);
      }
    });

    server.listen(preferredPort, '127.0.0.1', () => {
      resolve({ server, port: server.address().port });
    });
  });
}

/* ----------------------------- 配置（磁盘 JSON） ----------------------------- */

function prefsFile() {
  return path.join(app.getPath('userData'), 'prefs.json');
}

function readPrefs() {
  try {
    return JSON.parse(fs.readFileSync(prefsFile(), 'utf8'));
  } catch {
    return null;
  }
}

function writePrefs(patch) {
  try {
    fs.mkdirSync(app.getPath('userData'), { recursive: true });
    fs.writeFileSync(prefsFile(), JSON.stringify(patch, null, 2), 'utf8');
    return true;
  } catch (err) {
    console.error('写入 prefs.json 失败：', err);
    return false;
  }
}

/* ----------------------------- 后端发现（Node 侧无 CORS） ----------------------------- */

async function probeHealth(base, timeoutMs) {
  const url = String(base || '').trim().replace(/\/+$/, '');
  const t0 = Date.now();
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    const res = await fetch(url + '/api/health', { signal: ctrl.signal });
    clearTimeout(timer);
    return { url, ok: res.ok, status: res.status, ms: Date.now() - t0 };
  } catch {
    return { url, ok: false, status: 0, ms: Date.now() - t0 };
  }
}

const DEFAULT_CANDIDATES = [
  'http://127.0.0.1:8000',
  'http://localhost:8000',
];

/* ----------------------------- 窗口与导航 ----------------------------- */

function pageUrl(name) {
  return `http://127.0.0.1:${serverPort}/${name}`;
}

function navTo(name) {
  if (mainWindow) mainWindow.loadURL(pageUrl(name));
}

function buildMenu() {
  const nav = (label, page) => ({ label, click: () => navTo(page) });
  const template = [
    {
      label: '导航',
      submenu: [
        nav('工作台', 'index.html'),
        nav('连接控制台', 'connect.html'),
        nav('帮助与关于', 'about.html'),
      ],
    },
    {
      label: '视图',
      submenu: [
        { role: 'reload', label: '重新加载' },
        { role: 'toggleDevTools', label: '开发者工具' },
        { type: 'separator' },
        { role: 'togglefullscreen', label: '全屏' },
      ],
    },
    {
      label: '帮助',
      submenu: [nav('关于', 'about.html')],
    },
    {
      label: '文件',
      submenu: [{ role: 'quit', label: '退出' }],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1100,
    minHeight: 700,
    title: 'RECON LAB',
    autoHideMenuBar: false,
    backgroundColor: '#f5f2ec',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  mainWindow.loadURL(pageUrl('index.html'));
  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

/* ----------------------------- 生命周期 ----------------------------- */

app.whenReady().then(async () => {
  const { port } = await startServer(3000);
  serverPort = port;

  ipcMain.on('prefs:get', (event) => {
    event.returnValue = readPrefs();
  });
  ipcMain.handle('prefs:set', (_e, patch) => writePrefs(patch));
  ipcMain.handle('backend:scan', async (_e, candidates) => {
    const list = Array.isArray(candidates) && candidates.length ? candidates : DEFAULT_CANDIDATES;
    const seen = new Set();
    const probes = [];
    for (const c of [...DEFAULT_CANDIDATES, ...list]) {
      const key = String(c || '').trim().replace(/\/+$/, '');
      if (!key || seen.has(key)) continue;
      seen.add(key);
      probes.push(probeHealth(key, 800));
    }
    return Promise.all(probes);
  });
  ipcMain.handle('app:info', () => ({
    version: app.getVersion(),
    electron: process.versions.electron,
    chrome: process.versions.chrome,
    node: process.versions.node,
    userDataPath: app.getPath('userData'),
    appPath: app.getAppPath(),
  }));
  ipcMain.handle('shell:openExternal', (_e, url) => {
    if (typeof url === 'string' && /^https?:\/\//i.test(url)) return shell.openExternal(url);
    return false;
  });

  buildMenu();
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

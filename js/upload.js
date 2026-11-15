/**
 * upload.js — 文件选择、校验、缩略图 object URL 管理、FormData 构造
 * 严格保持用户选择顺序（环拍顺序影响重建），非图片拒绝，不压缩不重排。
 */

const files = [];     // File 对象，按用户选择顺序
const thumbUrls = []; // 与 files 一一对应的 object URL

const IMAGE_RE = /^image\//;

export function count() {
  return files.length;
}

export function totalBytes() {
  return files.reduce((n, f) => n + f.size, 0);
}

/** 追加图片文件；忽略非图片；返回实际加入的数量 */
export function addFiles(list) {
  let added = 0;
  for (const f of Array.from(list || [])) {
    if (!IMAGE_RE.test(f.type)) continue;
    files.push(f);
    thumbUrls.push(URL.createObjectURL(f));
    added++;
  }
  return added;
}

/** 移除第 i 张（并释放其 object URL） */
export function removeAt(i) {
  if (i < 0 || i >= files.length) return;
  files.splice(i, 1);
  URL.revokeObjectURL(thumbUrls.splice(i, 1)[0]);
}

/** 拖拽排序：把第 from 张移动到第 to 位，返回是否发生移动 */
export function reorder(from, to) {
  if (from < 0 || from >= files.length || to < 0 || to >= files.length || from === to) return false;
  const f = files.splice(from, 1)[0];
  const u = thumbUrls.splice(from, 1)[0];
  files.splice(to, 0, f);
  thumbUrls.splice(to, 0, u);
  return true;
}

/** 清空并释放所有 object URL */
export function clearFiles() {
  for (const u of thumbUrls) URL.revokeObjectURL(u);
  files.length = 0;
  thumbUrls.length = 0;
}

/** 快照（供 UI 渲染缩略图） */
export function snapshot() {
  return thumbUrls.map((url, i) => ({ url, index: i }));
}

/** 构造上传 FormData（字段名必须是 files；可选 project_name） */
export function buildFormData(projectName) {
  const fd = new FormData();
  for (const f of files) fd.append('files', f);
  const name = (projectName || '').trim();
  if (name) fd.append('project_name', name);
  return fd;
}

/** 字节 → 人类可读 */
export function formatBytes(n) {
  if (!n) return '0 B';
  const u = ['B', 'KB', 'MB', 'GB'];
  const i = Math.min(u.length - 1, Math.floor(Math.log(n) / Math.log(1024)));
  const v = n / Math.pow(1024, i);
  return `${v >= 100 ? Math.round(v) : v.toFixed(1)} ${u[i]}`;
}

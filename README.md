# RECON LAB — 操作指南

**影像重建档案台** · 前端 + 后端协作的 SfM 影像重建系统操作手册。

## 项目简介

RECON LAB 是 SfM 影像重建系统的前端部分，一条链路覆盖「拍照采集 → 上传 → 重建 → 3D 预览」，同时以网页与 Electron 桌面两种形态交付。

- **双端同源**：浏览器直接静态托管，Electron 由主进程内嵌静态服务加载同一套页面（import map 必须经 HTTP），端口占用时自动回退
- **接口联调**：对接后端 13 个接口，字段、传参格式、模型返回形式与任务状态枚举见第 5 章「接口契约」
- **任务编排**：上传触发重建后轮询任务状态，含超时控制、异常态跳过与资源回收
- **3D 预览**：Three.js + GLTFLoader 加载后端 GLB，另支持 PLY / PCD / XYZ / TXT / CSV 点云本地直读
- **技术栈**：原生 ES Module + import map（零构建）/ Three.js / Electron · 后端为 Python FastAPI

> 前端部分与 AI 协作完成，接口契约、模块边界、代码审阅与联调由本人负责。

本指南面向三种角色，请按需阅读对应章节：

| 角色 | 阅读章节 |
|---|---|
| 后端运维 | 第 1 章「后端运维」、第 5 章「接口契约」 |
| 测试 / 验收 | 第 3 章「测试指南」、第 5 章「接口契约」 |
| 最终用户 | 第 4 章「用户操作指南」 |
| 参考 | 第 6 章「配置项」、第 7 章「文件结构」 |

---

## 0. 系统组成

| 组件 | 默认端口 | 说明 |
|---|---|---|
| 前端页面（本仓库） | 任意（如 8001 / 8002） | 静态站点，纯 HTML/CSS/ES Module，零构建 |
| 后端 SfM 重建服务 | `8000` | Python FastAPI + uvicorn，负责上传/重建/模型 |
| 采集服务 | `9000` | 相机控制，由后端经「启动采集服务」拉起 |
| 采集设备（香橙派 + 相机） | — | 现场拍照硬件，采集服务通过它取帧 |

**数据流**：前端 → `8000` 后端（健康检查 / 上传 / 重建 / 模型） ；后端 → `9000` 采集服务（拍照取帧）。前端不直接访问 `9000`，所有采集接口都经 `8000` 转发。

---

## 1. 后端运维指南

### 1.1 启动后端

后端是独立的 Python 服务，需在运行前端前先启动：

```bash
# 在 SfM 后端项目目录下
uvicorn main:app --host 0.0.0.0 --port 8000
# 或按后端项目自己的启动方式
```

启动后自检（返回 `{"status":"ok"}` 即正常）：

```bash
curl http://127.0.0.1:8000/api/health
```

> 前端页面加载时只做**一次**健康检查。若后端是在页面打开之后才启动的，用户需点击界面右上角「重新初始化」重新检查。

### 1.2 启动采集服务

采集服务（`9000`）由后端管理，不需要运维手工启动：

1. 用户在前端点「启动采集服务」 → 前端调 `POST /api/capture/service/start`。
2. 后端幂等地拉起 `9000` 采集服务（重复调用不会重复起服务）。
3. 采集服务连接香橙派相机，并把设备在线状态回报给后端。

运维需要保证：**后端进程有权限拉起 9000 服务、且 9000 端口未被占用**。

### 1.3 必须实现的接口（共 13 个）

前端只认这些接口，字段名与返回结构必须严格一致（详见第 5 章）：

- 核心 5 个：`health` / `upload` / `reconstruct` / `task` / `model`
- 鉴权 2 个：`login` / `register`
- 采集 6 个：`capture/service/status` / `capture/service/start` / `capture/start` / `capture/status` / `capture/stop` / `capture/latest`

### 1.4 CORS 与鉴权

- 前端经 HTTP 访问后端，属跨域请求。后端需放行前端来源的 **CORS**，并允许请求头 `Authorization`（启用鉴权时）与 `Content-Type`。
- 鉴权为**可选**：前端「设置 → 鉴权」关闭时不带 token；开启时所有请求附 `Authorization: Bearer <token>`。后端若未实现鉴权，请让用户保持鉴权开关**关闭**。

### 1.5 健康自检（一键 curl 脚本）

```bash
B=http://127.0.0.1:8000

# 1. 健康检查
curl -s $B/api/health

# 2. 注册 + 登录（鉴权可选）
curl -s -X POST $B/api/register -d "username=tester&password=123456"
curl -s -X POST $B/api/login    -d "username=tester&password=123456"

# 3. 上传两张图（字段名必须是 files）
curl -s -X POST $B/api/upload \
  -F "files=@/path/a.jpg" -F "files=@/path/b.jpg" -F "project_name=demo"

# 4. 触发重建（用上一步返回的 project_id，此处示例为 1）
curl -s -X POST $B/api/reconstruct -F "project_id=1"

# 5. 轮询任务（用上一步返回的 task_id，此处示例为 1）
curl -s $B/api/task/1

# 6. 下载模型（用 project_id）
curl -s -o model.glb $B/api/model/1

# 7. 采集服务状态 / 启动
curl -s $B/api/capture/service/status
curl -s -X POST $B/api/capture/service/start

# 8. 开始拍照（JSON 请求体）
curl -s -X POST $B/api/capture/start \
  -H "Content-Type: application/json" \
  -d '{"poses":30,"interval":1.0,"width":1280,"height":720,"quality":90}'

# 9. 查询拍照进度 / 最新一帧（用返回的 job_id）
curl -s "$B/api/capture/status?job_id=xxx"
curl -s "$B/api/capture/latest?job_id=xxx" -o latest.jpg
```

---

## 2. 前端部署

### 2.1 静态托管

前端无构建、无框架，但用了 **ES Module + import map**，必须经 HTTP 访问，**不能 `file://` 双击打开**：

```bash
# 任选其一
npx serve .                     # 或
python -m http.server 8001      # 访问 http://127.0.0.1:8001
```

### 2.2 配置后端地址

- 默认后端地址 `http://127.0.0.1:8000`。
- 界面右上角齿轮「设置 → 后端地址」可改，保存后立即生效并持久化到浏览器本地。

### 2.3 Three.js CDN 与本地化

- 默认经 import map 从 jsDelivr 加载 `three@0.160.0`。
- **CDN 不稳定时**：把 `three.module.js` 与 `examples/jsm/` 下载到 `assets/libs/`，再把 `index.html` 的 import map 改为：

```html
<script type="importmap">
{ "imports": {
    "three": "./assets/libs/three.module.js",
    "three/addons/": "./assets/libs/"
} }
</script>
```

---

## 3. 测试指南

### 3.1 测试环境准备

1. 启动后端（第 1.1 节），确认 `GET /api/health` 返回 `ok`。
2. 启动前端静态服务（第 2.1 节）。
3. 浏览器打开前端地址，观察加载完成后左下角/工作区显示「就绪」。

### 3.2 后端接口自测

直接按第 1.5 节的 curl 脚本逐条跑通，确认 13 个接口的请求体与返回字段与第 5 章一致。

### 3.3 前端功能验收清单

| # | 测试项 | 操作步骤 | 预期结果 |
|---|---|---|---|
| 1 | 健康检查（在线） | 后端在线时打开页面 | 加载完成，工作区「就绪」，「启动采集服务」按钮可用 |
| 2 | 健康检查（离线） | **不启动后端**打开页面 | 提示「后端未启动」；采集面板「启动采集服务」按钮禁用且显示「后端离线」 |
| 3 | 后端恢复 | 后端离线页面点右上角「重新初始化」 | 重新健康检查，恢复后按钮重新启用 |
| 4 | 注册 / 登录 | 右下角「登录」→ 注册 → 登录 | 右上角显示用户名，登录按钮变为「退出登录」 |
| 5 | 本地上传选图 | 「选择图片」选多张（含一张非图片） | 画廊按选择顺序显示缩略图，非图片被忽略 |
| 6 | 完整预览 + 拖拽排序 | 画廊点「查看全部」→ 拖动缩略图 | 拖拽时目标图左/右缘出现琥珀插入线，松手后顺序更新，主图高亮不跳错 |
| 7 | 上传并重建 | 选图后点「上传并重建」（或 `ENTER`） | 进度条推进 → 自动加载并展示 GLB 模型 |
| 8 | 点云 / GLB 导入 | 「导入点云」（或 `P`）选 PLY/GLB | 3D 预览，不经过后端 |
| 9 | 启动采集服务 | 点「启动采集服务」 | 状态「采集服务」变「运行中」，设备行显示在线 |
| 10 | 开始拍照 | 点「开始拍照（30 张）」 | 出现进度条，每秒刷新，拍满后显示「已采集 30 张 / 项目 N」 |
| 11 | 已采集组 | 拍照完成后看左栏 | 出现「已采集组」卡片：封面 + 张数 + 项目 ID +「使用这组照片/放弃」 |
| 12 | 封面占位 | 无采集或封面加载失败 | 封面显示**灰度占位 gif**，不出现破碎图片图标 |
| 13 | 使用采集组重建 | 点「使用这组照片」→ 点「开始重建」 | 直接用服务器上照片重建（不再重复上传） |
| 14 | 放弃采集组 | 点「放弃」 | 卡片移除，服务器照片未删除（仅前端解除引用） |
| 15 | 重置 | 按 `R` | 停止轮询、清空图片、移除模型、释放资源 |

### 3.4 异常场景重点验证

- **后端未运行**：验证第 2、3 项 —— 按钮禁用逻辑基于「一次性健康检查」，不是持续轮询；后端后启动必须点「重新初始化」。
- **封面加载失败**：把采集服务关掉后点已采集组封面，确认兜底 gif 生效。
- **采集服务未启动就拍照**：「开始拍照」按钮应保持禁用（依赖服务运行中）。

### 3.5 常见问题排查

| 现象 | 可能原因 | 处理 |
|---|---|---|
| 页面一直「后端未启动」 | 后端没起 / 端口不对 / CORS 拦截 | 检查 8000 端口与 CORS 放行 |
| 「启动采集服务」一直灰（后端离线） | 健康检查时后端未就绪 | 起后端后点「重新初始化」 |
| 拍照进度条不动 | 采集服务未拉起 / 相机被占用 | 查 9000 端口与相机占用 |
| 模型加载失败 | `/api/model` 未返回 GLB | 确认返回 GLB 二进制流 |
| 拖拽排序乱 | （旧版已修复） | 升级到最新前端 |

---

## 4. 用户操作指南

### 4.1 页面布局速览

- **左栏上**：品牌 + 时钟。
- **左栏下**：已采集组卡片 + 图片序列画廊（本地选图）。
- **右栏**：采集面板（启动服务 / 拍照）+ 个人工作区（当前工序 / 进度 / 规格）。
- **底部**：五步工序带（连接 → 选图 → 上传 → 重建 → 展示）、操作按钮、快捷键提示。

### 4.2 路线 A：本地上传重建

1. **连接** —— 打开页面自动健康检查，确认「就绪」。
2. **选图** —— 点「选择图片」（或按 `O`），建议 10 张 Temple 环拍图，顺序影响重建结果。
3. **上传并重建** —— 点「上传并重建」（或按 `ENTER`）。
4. **查看模型** —— 重建完成自动加载 GLB；左键旋转、滚轮缩放、右键平移。

### 4.3 路线 B：现场采集重建（30 张）

1. **启动服务** —— 右栏采集面板点「启动采集服务」，等「采集服务 / 香橙派 / 相机」三项就绪。
2. **开始拍照** —— 点「开始拍照（30 张）」，等待进度条走完。
3. **确认采集组** —— 左栏出现「已采集组」卡片（封面 + 张数 + 项目 ID）。
   - 「使用这组照片」：选用后点「开始重建」，直接用服务器照片重建。
   - 「放弃」：弃用（服务器照片保留，仅前端解除引用）。
4. **查看结果** —— 重建完成自动展示模型。

> 说明：现场采集的照片存在**服务器**上，不会下载到本地画廊；画廊只显示本地选择的上传图。

### 4.4 完整图片预览与拖拽排序

- 画廊右上「查看全部 ✦」→ 打开全屏图片预览页。
- **切换**：`←` / `→` 键或两侧箭头；`ESC` 关闭。
- **拖拽排序**：按住缩略图拖动，目标图左/右缘出现琥珀插入线（左缘=插到它前面，右缘=插到它后面），松手即重排。
- 顺序影响重建，预览页顶部有中文提示。

### 4.5 点云 / GLB 本地导入

点「导入点云」（或按 `P`），选择 PLY / PCD / XYZ / TXT / CSV / GLB，直接 3D 预览，**不经过后端重建**。

### 4.6 登录与设置

- **登录**：右下角「登录」→ 注册或登录，成功后右上角显示用户名。
- **设置**：右上角齿轮，可改后端地址、轮询间隔、重建超时、鉴权开关、本地兜底模型，保存即生效。

### 4.7 快捷键

| 键 | 动作 |
|---|---|
| `ENTER` | 上传并重建 / 开始重建 |
| `O` | 选择图片 |
| `P` | 导入点云 |
| `R` | 重置 |
| `H` | 帮助 |
| `ESC` | 关闭覆盖层 |
| `←` / `→` | 预览页上一张 / 下一张 |

---

## 5. 接口契约

### 5.1 核心重建接口

| 方法 | 路径 | 请求 | 返回 |
|---|---|---|---|
| GET | `/api/health` | — | `{ status: "ok" }` |
| POST | `/api/upload` | FormData：`files`(多) + `project_name`(可选) | `{ project_id, images }` |
| POST | `/api/reconstruct` | FormData：`project_id` | `{ task_id }` |
| GET | `/api/task/{task_id}` | — | `{ status, error, result }` |
| GET | `/api/model/{project_id}` | — | GLB 二进制流 |

### 5.2 鉴权接口

| 方法 | 路径 | 请求（表单编码） | 返回 |
|---|---|---|---|
| POST | `/api/login` | `username` + `password` | `{ token, username }` |
| POST | `/api/register` | `username` + `password` | `{ user_id, username }` |

### 5.3 采集接口

| 方法 | 路径 | 请求 | 返回 |
|---|---|---|---|
| GET | `/api/capture/service/status` | — | `{ running, port, device: { id, ip, online } }` |
| POST | `/api/capture/service/start` | — | 幂等，拉起 9000 服务 |
| POST | `/api/capture/start` | JSON：`poses, interval, width, height, quality` | `{ job_id, project_id, total }` |
| GET | `/api/capture/status?job_id=…` | query | `{ state, frames, total, project_id, error, elapsed }` |
| POST | `/api/capture/stop` | JSON：`job_id` | — |
| GET | `/api/capture/latest?job_id=…` | query | 最新一帧图片 |

- 采集默认参数：`poses=30, interval=1.0, width=1280, height=720, quality=90`。
- 拍照任务 `state ∈ { capturing, finalizing, success, failed }`；前端每秒轮询一次 `status` 直到成功/失败。

### 5.4 铁律

- 上传字段名必须是 `files`（不是 `file`）；触发重建必须用 `FormData`（不是 JSON）。
- `task.status ∈ { pending, running, success, failed }`；`task.result` 是字符串，前端容错解析。
- `/api/model/{project_id}` 必须返回 GLB（不是 PLY）。
- 前端不传 `visualize` / `dense_kwargs` / `mesh_kwargs`，不调用 `reconstruct_full()`。
- 采集成功后**不自动重建、不自动上传**，只有用户点「开始重建」才触发 `POST /api/reconstruct`。

---

## 6. 配置项

定义于 `js/config.js`，运行时可经「设置」面板修改并持久化到 `localStorage['recon.prefs']`：

| 键 | 默认值 | 说明 |
|---|---|---|
| `apiBase` | `http://127.0.0.1:8000` | 后端地址 |
| `pollInterval` | `2000` | 任务轮询间隔（ms） |
| `reconstructTimeout` | `600000` | 重建超时（ms，10 分钟） |
| `useAuth` | `false` | 是否附加 `Authorization: Bearer` 头 |
| `localFallbackGlb` | `assets/models/mesh.glb` | 后端 GLB 失败时的本地兜底模型 |
| `capture.*` | `30 / 1.0 / 1280 / 720 / 90` | 拍照帧数 / 间隔 / 宽 / 高 / 质量 |

---

## 7. 文件结构

```
├─ index.html                 # 唯一页面入口：canvas + UI 覆盖层 + import map
├─ css/
│  └─ style.css              # 设计 Token + 全部组件样式（纸张/墨色/四状态色）
├─ js/
│  ├─ main.js                # 总入口：初始化、事件绑定、编排上传/采集/重建/预览
│  ├─ config.js              # 全局配置：API 地址、轮询、超时、鉴权、采集参数、兜底模型
│  ├─ state.js               # 全局状态 + 状态机 + 订阅 + 重置
│  ├─ api.js                 # 封装全部后端接口（核心 + 鉴权 + 采集）
│  ├─ upload.js              # 文件选择、校验、object URL、FormData、拖拽重排
│  ├─ capture.js             # 采集编排：服务状态/启动/拍照/轮询/错误映射（不碰 DOM）
│  ├─ poll.js                # 重建任务轮询、超时、定时器清理
│  ├─ pointcloud.js          # 本地点云导入解析（PLY/PCD/XYZ/TXT/CSV）
│  ├─ viewer.js              # Three.js 场景、灯光、OrbitControls、GLTFLoader
│  ├─ ui.js                  # 唯一触碰 DOM 的模块：render(snapshot) 统一刷新
│  └─ auth.js                # token 读写、Authorization 头（可选）
├─ assets/
│  ├─ images/icons-image.gif # 采集封面占位 gif（无图/加载失败时兜底）
│  ├─ models/mesh.glb        # 本地兜底 GLB
│  └─ libs/                  # 可选：CDN 不稳定时放本地 Three.js
└─ README.md
```

模块边界：`config/state/auth/api/upload/poll/capture` 不碰 DOM；`ui` 是唯一触碰 DOM 的模块，经 `render(snapshot)` 统一刷新；`viewer` 只负责 3D；`main` 负责编排与事件绑定。

---

## 8. 已知限制

- **模型偏暗**：后端目前顶点着色（非纹理贴图），前端已加强补光补偿。
- **图片顺序影响重建**：前端严格保持选择顺序，不压缩、不重排、非图片拒绝。
- **健康检查非实时**：只在加载 / 重新初始化 / 重置时执行一次，后端后启动需手动「重新初始化」。
- **采集照片不落本地**：采集结果存服务器，前端画廊不显示，仅在「已采集组」卡片展示封面。
- **内存与定时器**：重置时释放全部 `URL.createObjectURL`、清理轮询/超时定时器、`dispose` 旧模型。

---

## License

本仓库暂未声明开源许可（License 未指定）。如需公开使用，请自行补充 `LICENSE` 文件。

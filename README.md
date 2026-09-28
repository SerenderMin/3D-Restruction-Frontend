<h1 align="center">RECON LAB</h1>
<p align="center"><b>影像重建档案台</b> · STRUCTURE FROM MOTION · ANALYSIS OS</p>
<p align="center">
  <a href="#"><img src="https://img.shields.io/badge/Three.js-0.160.0-a85a1e?style=flat-square&logo=threedotjs&logoColor=white" alt="Three.js"></a>
  <a href="#"><img src="https://img.shields.io/badge/ES%20Modules-native-3d7a52?style=flat-square&logo=javascript&logoColor=white" alt="ES Modules"></a>
  <a href="#"><img src="https://img.shields.io/badge/build-none_%E9%9B%B6%E6%9E%84%E5%BB%BA-1a1a1a?style=flat-square" alt="零构建"></a>
  <a href="#"><img src="https://img.shields.io/badge/%E6%88%90%E5%93%81-GLB_%2F_%E7%82%B9%E4%BA%91-b5821e?style=flat-square" alt="GLB / 点云"></a>
</p>

---

SfM 影像重建系统的**前端页面**：上传一组环拍图片 → 后端执行稀疏 / 稠密重建与网格化 → 前端用 Three.js 展示 GLB 模型。

设计风格为 **RHINE LAB 米白工作台**——单主题 + 四状态色（`ok / warn / err / busy`），零框架、零构建工具，纯 HTML + CSS + 原生 ES Module。

> ⚙️ 本仓库仅包含前端。后端为独立的 SfM 重建服务（Python / FastAPI + uvicorn，默认 `http://127.0.0.1:8000`），需另行运行。

---

## 目录

- [特性](#特性)
- [界面预览](#界面预览)
- [快速开始](#快速开始)
- [使用流程](#使用流程)
- [快捷键](#快捷键)
- [接口契约](#接口契约)
- [状态机](#状态机)
- [文件结构](#文件结构)
- [设计系统](#设计系统)
- [配置项](#配置项)
- [本地点云导入](#本地点云导入)
- [Three.js 本地化与兜底模型](#threejs-本地化与兜底模型)
- [已知限制与注意事项](#已知限制与注意事项)
- [License](#license)

---

## 特性

- 🗂️ **环拍影像上传** —— 多选 / 拖拽选图，严格保持选择顺序（顺序影响重建），非图片自动拒绝，不压缩不重排。
- 🔄 **全流程编排** —— `上传 → 触发重建 → 轮询任务 → 加载模型` 一键贯通，进度条 + 计时 + ETA。
- 🧊 **GLB 模型展示** —— Three.js `GLTFLoader` 加载，自动居中取景，ACES 色调映射，米白影棚背景 + 三向补光。
- ☁️ **本地点云预览** —— 不经过后端，直接导入 PLY / PCD / XYZ / TXT / CSV 点云并 3D 预览。
- 🎛️ **可配置终端** —— 后端地址、轮询间隔、重建超时、鉴权开关、兜底模型路径均可在「设置」面板调整并持久化。
- 🎨 **统一设计系统** —— 纸张 / 墨色灰度 + 四状态色，`prefers-reduced-motion` 无障碍降级。
- 🧩 **清晰模块边界** —— `config/state/auth/api/upload/poll` 不碰 DOM，`ui` 是唯一触碰 DOM 的模块。

## 界面预览

<!-- 截一张主界面图放到 docs/，然后取消下面这行注释：
![RECON LAB 主界面](docs/screenshot.png)
-->

主界面由一个全屏 3D 画布 + 覆盖层 UI 组成：品牌抬头、今日事项清单、影像序列缩略图、个人工作区（当前工序 / 进度条 / 规格表）、五步工序带，以及右下角的 HELP / SETTINGS 覆盖面板。

## 快速开始

**前置条件**

- 现代浏览器（Chrome / Edge / Firefox / Safari 均可）
- 已运行的后端 SfM 重建服务（默认 `http://127.0.0.1:8000`）

**启动**

直接以静态站点打开即可（无需构建）。因使用 ES Module 与 import map，**需通过 HTTP 服务访问**，不要用 `file://` 双击打开：

```bash
# 任选其一
npx serve .                  # 或
python -m http.server 8001   # 然后访问 http://127.0.0.1:8001
```

> 页面启动即调用 `GET /api/health` 做健康检查，因此需同时运行后端（默认 `http://127.0.0.1:8000`，可在右上角「设置」修改）。

## 使用流程

1. **连接** —— 页面加载自动健康检查，确认后端存活。
2. **选图** —— 点击「选择图片」或按 `O`，选择一组环拍图（建议 10 张 Temple 环拍）。
3. **上传并重建** —— 点击「上传并重建」或按 `ENTER`，依次执行上传 → 触发重建 → 轮询任务。
4. **查看模型** —— 重建完成后自动加载 GLB；鼠标拖拽旋转、滚轮缩放、右键平移。
5. **（可选）点云预览** —— 按 `P` 直接导入本地点云，独立于后端重建流程。

## 快捷键

| 键 | 动作 |
|---|---|
| `ENTER` | 上传并重建 |
| `O` | 选择图片 |
| `P` | 导入点云 |
| `R` | 重置（停止轮询、清空图片、移除模型、释放资源） |
| `H` | 帮助（操作说明与接口参考） |
| `ESC` | 关闭覆盖层 |

**鼠标**：左键拖拽旋转 · 滚轮缩放 · 右键拖拽平移 · 自动取景。

## 接口契约

严格对齐后端，勿改：

| 方法 | 路径 | 请求 | 返回 |
|---|---|---|---|
| GET | `/api/health` | — | `{ status: "ok" }` |
| POST | `/api/upload` | FormData：`files`(多) + `project_name`(可选) | `{ project_id, images }` |
| POST | `/api/reconstruct` | FormData：`project_id` | `{ task_id }` |
| GET | `/api/task/{task_id}` | — | `{ status, error, result }` |
| GET | `/api/model/{project_id}` | — | GLB 文件流 |

**铁律：**

- 上传字段名必须是 `files`（不是 `file`）；触发重建必须用 `FormData`（不是 JSON）。
- `task.status ∈ { pending, running, success, failed }`。
- `task.result` 是字符串，前端用容错解析，不直接 `JSON.parse`。
- `/api/model/{project_id}` 必须返回 GLB（不是 PLY）。
- 前端不传 `visualize` / `dense_kwargs` / `mesh_kwargs`，不调用 `reconstruct_full()`。

## 状态机

```
IDLE → HEALTH_CHECKING → READY
                           ↓
      UPLOADING → TRIGGERING → POLLING → MODEL_LOADING → DISPLAYED
           ↓            ↓          ↓            ↓
           └────────── FAILED ────┴────────────┘ → TIMEOUT
```

状态 → 四状态色映射：`pending→warn`、`running/busy→busy`、`success→ok`、`failed→err`、`超时→warn`。

## 文件结构

```
├─ index.html                 # 唯一页面入口：canvas + UI 覆盖层 + import map
├─ css/
│  └─ style.css              # 设计 Token + 全部组件样式（纸张/墨色/四状态色）
├─ js/
│  ├─ main.js                # 总入口：初始化、事件绑定、编排「上传→触发→轮询→加载」
│  ├─ config.js              # 全局配置：API 地址、轮询间隔、超时、鉴权开关、兜底模型
│  ├─ state.js               # 全局状态 + 状态机 + 订阅 + 重置
│  ├─ api.js                 # 封装所有后端接口（health/upload/reconstruct/task/model）
│  ├─ upload.js              # 文件选择、校验、object URL 管理、FormData 构造
│  ├─ poll.js                # 任务轮询、超时、定时器清理
│  ├─ pointcloud.js          # 本地点云导入解析（PLY/PCD/XYZ/TXT/CSV），不经过后端
│  ├─ viewer.js              # Three.js 场景、灯光、OrbitControls、GLTFLoader
│  ├─ ui.js                  # DOM 更新、状态文字、进度条、Toast、动效
│  └─ auth.js                # token 读写、Authorization 头（可选）
├─ assets/
│  ├─ models/mesh.glb        # 本地兜底 GLB（后端失败时静态预览）
│  └─ libs/                  # 可选：CDN 不稳定时放本地 Three.js
└─ README.md
```

模块职责边界：`config/state/auth/api/upload/poll` 不碰 DOM；`ui` 是唯一触碰 DOM 的模块，通过 `render(snapshot)` 统一刷新；`viewer` 只负责 3D；`main` 负责编排与事件。

## 设计系统

**纸张 / 墨色灰度**

| 角色 | 色值 |
|---|---|
| 主背景（纸张） | `#f5f2ec` |
| 次背景 | `#ece7de` / `#e2dcd0` |
| 主文字（墨色） | `#1a1a1a` |
| 强调（琥珀） | `#a85a1e` |

**四状态色**

| 状态 | 色值 | 含义 |
|---|---|---|
| `ok` | `#3d7a52` | 成功 / 就绪 / 完成 |
| `warn` | `#b5821e` | 警告 / 待处理 / 超时 |
| `err` | `#b83a2a` | 失败 / 错误 |
| `busy` | `#a85a1e` | 进行中 / 忙 |

规则：长度用 `rem`、细线用 `px`；状态只用这四种颜色，其余全是墨色灰度；动效只用 `--t-*` 速度 + `--e-*` 曲线；字号只用 `--fs-*`。

## 配置项

默认配置定义于 `js/config.js`，运行时可经「设置」面板修改并持久化到 `localStorage['recon.prefs']`：

| 键 | 默认值 | 说明 |
|---|---|---|
| `apiBase` | `http://127.0.0.1:8000` | 后端地址 |
| `pollInterval` | `2000` | 任务轮询间隔（ms） |
| `reconstructTimeout` | `600000` | 重建超时（ms，10 分钟） |
| `useAuth` | `false` | 是否附加 `Authorization: Bearer` 头 |
| `localFallbackGlb` | `assets/models/mesh.glb` | 后端 GLB 失败时的本地兜底模型 |

## 本地点云导入

右下角「导入点云」（或按 `P`）可直接加载本地点云做 3D 预览，独立于后端重建流程。支持格式：

- **PLY / PCD** —— 复用 Three.js 自带 loader 的 `parse()`。
- **XYZ / TXT / CSV** —— 轻量文本解析器（`x y z [i] [r g b]`，`#` 开头为注释行）。

点云会归一化到统一尺寸（源文件的毫米 / 大地坐标量级不影响显示），无颜色时用墨色避免白点融入背景。

## Three.js 本地化与兜底模型

- 默认经 **import map** 从 jsDelivr 加载 `three@0.160.0`（含 GLTFLoader / OrbitControls / PLYLoader / PCDLoader）。
- **CDN 不稳定时**：下载 `three.module.js` 与 `examples/jsm/` 到 `assets/libs/`，再把 `index.html` 的 import map 改为本地相对路径：

```html
<script type="importmap">
{
  "imports": {
    "three": "./assets/libs/three.module.js",
    "three/addons/": "./assets/libs/"
  }
}
</script>
```

- **本地静态预览**：把后端产物 `output/dense/mesh/mesh.glb` 拷到 `assets/models/mesh.glb`，后端模型加载失败时会自动回退到它（路径可在「设置」改）。

## 已知限制与注意事项

- **模型偏暗**：后端目前是顶点着色（非纹理贴图），前端已加强环境光 + 方向光 + 补光补偿。
- **图片顺序影响重建**：前端严格保持用户选择顺序，不压缩、不重排、非图片拒绝。
- **内存与定时器**：重置时释放全部 `URL.createObjectURL`、清理轮询 / 超时定时器、`dispose` 旧模型。
- **后端 CORS**：需放行 `Authorization`（如启用鉴权）与 `Content-Type`。

## License

本仓库暂未声明开源许可（License 未指定）。如需公开使用，请自行补充 `LICENSE` 文件。

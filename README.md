# RECON LAB — 影像重建档案台（前端）

SfM 影像重建系统的前端页面：上传一组环拍图片 → 后端执行稀疏/稠密重建与网格化 → 前端用 Three.js 展示 GLB 模型。

风格：**RHINE LAB 米白工作台**（单主题 + 四状态色 `ok/warn/err/busy`）。纯 HTML + CSS + 原生 ES Module，无框架、无构建工具。

---

## 一、启动

直接以静态站点打开即可（无需构建）。因使用 ES Module 与 import map，**需通过 HTTP 服务访问**，不要用 `file://` 双击打开：

```bash
# 任选其一
npx serve .                # 或
python -m http.server 8001 # 然后访问 http://127.0.0.1:8001
```

> 页面启动即调用 `GET /api/health` 做健康检查，因此需同时运行后端（默认 `http://127.0.0.1:8000`，可在右上角「设置」修改）。

---

## 二、接口契约（严格对齐，勿改）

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

---

## 三、文件结构（模块化）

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
│  ├─ models/mesh.glb        # 本地兜底 GLB（后端失败时静态预览，需自行放入）
│  └─ libs/                  # 可选：CDN 不稳定时放本地 Three.js
└─ README.md
```

模块职责边界：`config/state/auth/api/upload/poll` 不碰 DOM；`ui` 是唯一触碰 DOM 的模块，通过 `render(snapshot)` 统一刷新；`viewer` 只负责 3D；`main` 负责编排与事件。

---

## 四、状态机

```
IDLE → HEALTH_CHECKING → READY
                           ↓
      UPLOADING → TRIGGERING → POLLING → MODEL_LOADING → DISPLAYED
           ↓            ↓          ↓            ↓
           └────────── FAILED ────┴────────────┘ → TIMEOUT
```

状态 → 四状态色映射：`pending→warn`、`running/busy→busy`、`success→ok`、`failed→err`、`超时→warn`。

---

## 五、Three.js 与本地化

- 默认经 **import map** 从 jsDelivr 加载 `three@0.160.0`（含 GLTFLoader / OrbitControls）。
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

- 本地静态预览：把后端产物 `output/dense/mesh/mesh.glb` 拷到 `assets/models/mesh.glb`，后端模型加载失败时会自动回退到它（路径可在「设置」改）。

---

## 六、注意事项 / 已知限制

- **模型偏暗**：后端目前是顶点着色（非纹理贴图），前端已加强环境光 + 方向光补偿。
- **图片顺序影响重建**：前端严格保持用户选择顺序，不压缩、不重排、非图片拒绝。
- **内存与定时器**：重置时释放全部 `URL.createObjectURL`、清理轮询/超时定时器、`dispose` 旧模型。
- **点云预览**：右下角「导入点云」（或按 `P`）可直接加载本地 PLY/PCD/XYZ/TXT/CSV 点云做 3D 预览，独立于后端重建流程。
- 后端 CORS 需放行 `Authorization`（如启用鉴权）与 `Content-Type`。

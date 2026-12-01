<a id="top"></a>

<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/arclight-hero-dark.svg" />
  <source media="(prefers-color-scheme: light)" srcset="assets/arclight-hero-light.svg" />
  <img src="assets/arclight-hero-light.svg" alt="Arclight — 面向 AI 漫剧与视觉叙事的多智能体创作平台" width="100%" />
</picture>

<br /><br />

<p>
  <strong>面向 AI 漫剧与视觉叙事的多智能体创作平台</strong><br />
  <sub>让故事创作成为可审核、可追踪、可恢复的生产流水线，而不是一组彼此独立的模型调用。</sub>
</p>

<p>
  <a href="backend/pi_runtime/package.json"><img src="https://img.shields.io/badge/%CF%80_Pi-1.6.1-292b24?style=flat&labelColor=d6f64c&color=292b24" alt="Pi 1.6.1" /></a>
  <a href="backend/pyproject.toml"><img src="https://img.shields.io/badge/LangGraph-1.x-292b24?style=flat&logo=langchain&logoColor=d6f64c&labelColor=292b24&color=4d7c0f" alt="LangGraph 1.x" /></a>
  <a href="backend/pyproject.toml"><img src="https://img.shields.io/badge/Python-3.12+-292b24?style=flat&logo=python&logoColor=d6f64c&labelColor=292b24&color=3f4437" alt="Python 3.12+" /></a>
  <a href="backend/pyproject.toml"><img src="https://img.shields.io/badge/FastAPI-0.156+-292b24?style=flat&logo=fastapi&logoColor=d6f64c&labelColor=292b24&color=3f4437" alt="FastAPI" /></a>
  <a href="fronted/package.json"><img src="https://img.shields.io/badge/Next.js-16-292b24?style=flat&logo=nextdotjs&logoColor=fdfdf9&labelColor=292b24&color=3f4437" alt="Next.js 16" /></a>
  <a href="compose.yaml"><img src="https://img.shields.io/badge/PostgreSQL-17-292b24?style=flat&logo=postgresql&logoColor=d6f64c&labelColor=292b24&color=3f4437" alt="PostgreSQL 17" /></a>
  <a href="compose.yaml"><img src="https://img.shields.io/badge/Docker-Compose-292b24?style=flat&logo=docker&logoColor=d6f64c&labelColor=292b24&color=3f4437" alt="Docker Compose" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-292b24?style=flat&labelColor=292b24&color=686b60" alt="MIT License" /></a>
</p>

<p>
  <a href="#为什么是-arclight"><strong>设计理念</strong></a> &nbsp;·&nbsp;
  <a href="#核心能力"><strong>核心能力</strong></a> &nbsp;·&nbsp;
  <a href="#端到端创作流水线"><strong>创作流水线</strong></a> &nbsp;·&nbsp;
  <a href="#系统架构与技术栈"><strong>系统架构</strong></a> &nbsp;·&nbsp;
  <a href="#快速开始"><strong>快速开始</strong></a> &nbsp;·&nbsp;
  <a href="#账号模型服务配置"><strong>模型配置</strong></a> &nbsp;·&nbsp;
  <a href="#本地开发与验证"><strong>本地开发</strong></a> &nbsp;·&nbsp;
  <a href="#安全存储与运维参考"><strong>运维与安全</strong></a>
</p>

</div>

---

## 为什么是 Arclight？

**Arclight** 面向个人创作者、小型漫剧工作室与 AI 内容制作团队，打通从 **故事灵感 → 剧本 → 分镜 → 视觉资产 → 镜头媒体 → 配音字幕 → 成片导出** 的完整创作链路。

在这里，创作者掌握叙事方向与关键审核决策；基于 **π Pi** 运行时的专业 Agent 承担结构化创作任务；服务端统一负责不可变版本持久化、精确依赖追踪、权限隔离与异步任务恢复。

| 设计原则 | 工程落地 |
| :--- | :--- |
| **内容优先，而非聊天优先** | 剧本、分镜、镜头与视觉资产作为独立不可变版本持久化，不依赖聊天记录保存业务事实。 |
| **模型负责创作，代码负责执行** | Agent 输出全部经过 Pydantic 合同校验；状态迁移、审核门禁、并发调度与版本一致性由服务端强约束。 |
| **人工审核内建于流程** | 基于 LangGraph `interrupt` / `Command` 暂停与恢复，审核严格绑定精确内容版本与运行修订号。 |
| **显式能力声明，解耦供应商** | 业务与前端不按供应商或模型名硬编码能力，协议差异集中在适配层，能力由显式合同声明。 |
| **历史不可篡改，依赖可追溯** | 数据库触发器保护已保存内容与来源证据，不可变依赖清单支持确定性失效传播与影响分析。 |

---

## 核心能力

<table>
  <tr>
    <td width="50%" valign="top">
      <p><img src="assets/icons/canvas.svg" width="40" height="40" alt="贴纸画布" /></p>
      <strong>贴纸画布与多角色协作</strong>
      <p>基于 Next.js 16、React 19、shadcn/ui 与 React Flow 打造的轻盈故事拼贴画布，支持节点拖拽、服务端视角保存、真实版本连线与列表视图切换。</p>
      <sub><code>JWT 可撤销会话</code> · <code>Owner / Editor / Viewer</code> · <code>URL 状态恢复</code></sub>
    </td>
    <td width="50%" valign="top">
      <p><img src="assets/icons/agents.svg" width="40" height="40" alt="全链路多智能体" /></p>
      <strong>全链路多智能体创作</strong>
      <p>覆盖故事来源与修订、提炼、大纲、编剧（含场景/章节/段落级<strong>局部改写</strong>）、导演分镜、制片规划、美术指导与连续性审查，支持手工起稿与角色别名确认。</p>
      <sub><code>π Pi 运行时</code> · <code>局部精修</code> · <code>版本绑定审核门禁</code></sub>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <p><img src="assets/icons/visual-bible.svg" width="40" height="40" alt="视觉资产库与 Visual Bible" /></p>
      <strong>视觉资产库与 Visual Bible</strong>
      <p>统一管理角色、场景、道具与风格四类目录，提供独立修订号、乐观锁保护、归档恢复与引用反查；支持不可变原图审核、人工选用及逐字段版本化的 Visual Bible 规范。</p>
      <sub><code>四类资产目录</code> · <code>Owner CAS 锁</code> · <code>不可变原图候选</code></sub>
    </td>
    <td width="50%" valign="top">
      <p><img src="assets/icons/multimodal.svg" width="40" height="40" alt="多模态生产与成片交付" /></p>
      <strong>多模态生产与成片交付</strong>
      <p>按账号独立管理文字、图片、视频、语音四类模型服务与音色目录发现；打通镜头媒体生成、配音合成、字幕与时间轴编排、单图预览及真实 FFmpeg MP4 渲染交付。</p>
      <sub><code>Text · Image · Video · Speech</code> · <code>时间轴编排</code> · <code>FFmpeg MP4</code></sub>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <p><img src="assets/icons/lineage.svg" width="40" height="40" alt="精确依赖与有限任务上下文" /></p>
      <strong>精确依赖与有限任务上下文</strong>
      <p>通过不可变依赖清单（<code>DependencyManifest</code>）实现确定性失效传播与上游变更影响分析；启动事务冻结 <code>context/1</code> 有限上下文，支持 <code>context-trace/1</code> 全链路追溯。</p>
      <sub><code>DependencyManifest</code> · <code>context/1</code> · <code>按轮次追加证据</code></sub>
    </td>
    <td width="50%" valign="top">
      <p><img src="assets/icons/reliability.svg" width="40" height="40" alt="持久化保护与高可靠调度" /></p>
      <strong>持久化保护与高可靠调度</strong>
      <p>PostgreSQL 与 SQLite 均内置不可变触发器防止覆写历史版本；采用 Outbox、执行租约与心跳驱动 5 类独立 Celery 队列，支持死信显式重放、费用账本与 Linux Landlock + seccomp 隔离。</p>
      <sub><code>5 独立 Celery 队列</code> · <code>Outbox & 租约</code> · <code>Landlock + seccomp</code></sub>
    </td>
  </tr>
</table>

---

## 端到端创作流水线

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/pipeline-dark.svg" />
  <source media="(prefers-color-scheme: light)" srcset="assets/pipeline-light.svg" />
  <img src="assets/pipeline-light.svg" alt="Arclight 端到端创作流程与人工审核门禁" width="100%" />
</picture>

> [!NOTE]
> 剧本、分镜及视觉资产候选均设有独立审核门禁；工作流生成内容必须通过对应版本绑定的审核后才能进入下游，确保每次创作迭代都可追溯、可回溯、不漂移。

---

## 系统架构与技术栈

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/architecture-dark.svg" />
  <source media="(prefers-color-scheme: light)" srcset="assets/architecture-light.svg" />
  <img src="assets/architecture-light.svg" alt="Arclight 系统技术架构图" width="100%" />
</picture>

<br />

| 层级 | 核心技术与组件 |
| :--- | :--- |
| **智能体与工作流编排** | `π Pi 1.6.1 (Node 24)` · `LangGraph 1.x` · `LangChain 1.4` · `MCP 2.3+` · `Pydantic v2` |
| **前端与交互画布** | `Next.js 16` · `React 19` · `TypeScript` · `Tailwind CSS v4` · `shadcn/ui (Radix)` · `React Flow` |
| **后端与数据持久化** | `Python 3.12+` · `FastAPI 0.156+` · `SQLAlchemy 2` · `Alembic` · `PostgreSQL 17` · `Redis 7.4` |
| **异步调度与媒体隔离** | `Celery 5.5 (5 独立队列)` · `MinIO / S3 (版本化)` · `FFmpeg` · `Linux Landlock + seccomp` · `Docker Compose` |

> 专业创作 Agent（制片、编剧、导演、美术指导、连续性审查）由基于 **π Pi** 的 Node.js 运行时驱动，通过 `application/agent_runtime/pi_bridge.py` 与 Python 工作流及 LangGraph 持久化 Checkpoint 桥接；SQLite 仅用于单进程开发与测试。

---

## 快速开始

### 环境要求

- **容器一键启动（推荐）**：Docker 与 Docker Compose
- **本地源码开发**：Python `>=3.12,<3.14`、[uv](https://docs.astral.sh/uv/)、Node.js `24`

### 使用 Docker Compose 一键启动

在仓库根目录执行：

```bash
# macOS / Linux
cp .env.example .env
docker compose up --build -d
```

```powershell
# Windows PowerShell
Copy-Item ".env.example" ".env"
docker compose up --build -d
```

> [!TIP]
> 若仓库中已存在 `.env`，请保留原文件并参考 [.env.example](.env.example) 调整配置。首次启动会自动执行 Alembic 业务表迁移、LangGraph Checkpoint 初始化与私有 MinIO 桶初始化。

### 服务入口

| 服务 | 默认地址 | 说明 |
| :--- | :--- | :--- |
| **Web 创作产品** | [http://localhost:8080](http://localhost:8080) | 首次访问直接注册账号即可进入创作画布 |
| **FastAPI / Swagger** | [http://localhost:8000/docs](http://localhost:8000/docs) | 交互式 OpenAPI 合同与接口文档 |
| **开发调试令牌** | `local-development-token-change-me` | 仅限本地 API 调试，生产环境禁用 |

### 无密钥离线演示

若需在不配置外部模型密钥的环境中体验完整流程，可在 `.env` 中显式设置 `ARCLIGHT_PROVIDER=mock`，使用合成结果跑通文本创作、审核与编排链路（不代表真实模型质量或外部服务验收）。

---

## 账号模型服务配置

登录后可在顶栏打开 **「模型服务配置」**，按账号独立管理四类模态连接与 Fernet 加密凭证：

| 模态 | 已注册预设与协议支持 |
| :--- | :--- |
| **文字** | OpenAI Chat Completions、Google Gemini、DashScope 原生文字/多模态，支持自定义公网 HTTPS 网关 |
| **图片** | OpenAI Images、智谱 CogView、火山 Seedream、SiliconFlow、Google Gemini、DashScope 千问图像 |
| **视频** | 火山 Seedance、智谱 CogVideo、阿里 Wan、Google Gemini Omni、xAI Grok Imagine、自定义 Veo |
| **语音** | DashScope Qwen TTS、SiliconFlow（CosyVoice2 / MOSS-TTSD）、OpenAI TTS |

- **显式能力验证**：已登记的精确文字模型直接使用已知能力；未知文字模型可在保存后点击「同意并验证模型」，由系统发送合成测试校验结构化输出、工具调用与图片输入能力（供应商可能计费）。
- **凭证冻结与任务重试**：新任务启动时冻结当前账号连接快照，后续修改配置仅影响新任务；失败任务支持保留原配置「重试任务」或复用原输入「使用当前配置重新发起」（`POST /api/v1/runs/{id}/restart`）。

<details>
<summary><strong>自定义语音音色目录接口协议</strong></summary>

自定义网关可在同一 Base URL 下提供 `GET /audio/voice-catalog?model=<模型 ID>`（Bearer 鉴权），返回如下 JSON 结构：

```json
{
  "models": {
    "<模型 ID>": [
      {
        "id": "voice-id",
        "label": "音色名称",
        "description": "音色描述（可选）"
      }
    ]
  }
}
```

</details>

---

## 项目结构

<details open>
<summary><strong>展开 / 收起仓库目录一览</strong></summary>

```text
Arclight/
├── backend/                     # FastAPI、LangGraph、Pi 运行时与后台 Worker
│   ├── pi_runtime/              # Node.js Pi 运行时与测试
│   ├── src/arclight/
│   │   ├── api/                 # REST API 路由与数据合同
│   │   ├── application/         # 业务编排与应用服务（含 agent_runtime Pi 桥接层）
│   │   ├── domain/              # 领域模型、能力声明与协议合同
│   │   ├── agents/              # 专业创作 Agent（提炼 / 大纲 / 编剧 / 改写等）
│   │   ├── agent_skills/        # Agent 技能包（美术 / 导演 / 制片 / 连续性等）
│   │   ├── workflows/           # LangGraph 持久化工作流与 Checkpoint
│   │   ├── providers/           # 多协议模型适配层（文字 / 图片 / 视频 / 语音）
│   │   ├── media/               # 受限媒体子进程、解码校验与 FFmpeg 渲染
│   │   ├── storage/             # 私有 MinIO / S3 与本机对象存储、安全回收
│   │   ├── persistence/         # SQLAlchemy 模型、触发器与仓储
│   │   ├── workers/             # Celery 应用、多队列 Worker 与密钥运维
│   │   └── mcp/                 # MCP 工具集成
│   ├── migrations/              # Alembic 数据库迁移脚本
│   ├── tests/                   # 后端单元测试与集成测试
│   └── pyproject.toml
├── fronted/                     # Next.js 16 + TypeScript 前端（目录名为 fronted）
│   ├── src/app/                 # App Router 页面、布局与同源 API 代理
│   ├── src/features/            # 按业务域拆分的模块（画布 / 编辑 / 资产 / 音视频 / 渲染等）
│   ├── src/components/          # shadcn/ui 基础组件与共享展示组件
│   ├── src/lib/                 # 浏览器客户端、服务端代理与路由工具
│   ├── tests/                   # Playwright 端到端回归测试
│   └── README.md                # 前端详细架构与路由说明
├── assets/                      # 品牌视觉、图标与架构图 SVG 资源
├── infra/                       # 基础设施镜像（私有 MinIO 构建等）
├── .github/workflows/           # CI 流水线（后端测试、静态检查、前端构建与 E2E）
├── compose.yaml                 # 全栈服务与多队列 Worker 编排
├── .env.example                 # 环境变量配置模板
├── PRODUCT.md                   # 产品定位与品牌原则
├── DESIGN.md                    # 视觉与交互设计规范
└── LICENSE                      # MIT 许可证
```

</details>

---

## 本地开发与验证

### 后端与 π Pi 运行时（在 `backend/` 目录执行）

```powershell
# 安装后端与 Pi 运行时依赖
uv sync
npm --prefix pi_runtime ci

# 执行数据库迁移与 Checkpoint 初始化
uv run alembic upgrade head
uv run python -m arclight.workflows.checkpoints

# 启动 API 服务
uv run uvicorn arclight.main:app --reload --host 127.0.0.1 --port 8000

# 静态检查、后端测试与 Pi 运行时测试
uv run ruff check src tests
uv run mypy src
uv run pytest
npm --prefix pi_runtime test
```

> [!NOTE]
> 本地调试媒体与异步任务时，需要启动 5 个独立队列进程（`workflow`、`generation.interactive`、`generation.batch`、`scheduler.control`、`generation.recovery`）及 `beat`；Windows 环境需附加 `--pool=solo`。具体命令可参考 [compose.yaml](compose.yaml)。

### 前端工作台（在 `fronted/` 目录执行）

```powershell
npm ci
npm run dev          # 开发服务器：http://127.0.0.1:3000

# 类型检查、格式校验、生产构建与 E2E 测试
npm run typecheck
npm run format:check
npm run build
npm run test:e2e     # 自动启动临时 SQLite + Mock API，不触碰业务库或收费模型
```

更多前端目录职责、渲染边界、URL 路由与部署细节请查阅 [fronted/README.md](fronted/README.md)。

---

## 安全、存储与运维参考

<details>
<summary><strong>凭证加密、密钥轮换与出站网络安全</strong></summary>

- **凭证加密**：API 与所有 Worker 共用同一把 Fernet 主密钥。开发环境首次使用时自动生成至 `backend/.local/service-secrets/master.key`（Compose 挂载于 `service-secrets` 卷）；正式部署应通过 `ARCLIGHT_SERVICE_ENCRYPTION_KEY` 或 `ARCLIGHT_SERVICE_ENCRYPTION_KEY_FILE` 二选一注入稳定密钥，并与数据库同步备份。
- **密钥轮换**：将新密钥设为主密钥，旧密钥通过 `ARCLIGHT_SERVICE_ENCRYPTION_PREVIOUS_KEYS`（JSON 数组）或 `_FILE` 注入，在 `backend/` 依次执行：
  ```powershell
  uv run python -m arclight.workers.service_keys check
  uv run python -m arclight.workers.service_keys rotate --apply --actor <运维身份>
  ```
  完成后重启全部进程，移除旧密钥并再次 `check` 通过后撤下旧密钥。
- **出站安全**：自定义模型地址仅允许公网 HTTPS/443，禁止 IP 字面量、内网地址、URL 凭证、查询参数、重定向及环境代理；执行时校验全部 DNS 解析结果并固定连接 IP。生产部署仍须配合网络层出站防火墙阻断内网与云元数据地址。
- **配置隔离与审计**：读取接口不返回明文或密文，浏览器不持久化 API Key；个人配置审计可通过 `GET /api/v1/me/model-services/audit` 分页查询。

</details>

<details>
<summary><strong>媒体子进程隔离与上传校验规格</strong></summary>

- **统一校验上限**：
  - 静态 PNG/JPEG：最大 `1 MiB`、`400 万像素`、最长边 `4096`
  - UTF-8 TXT/Markdown：最大 `256 KiB`
  - WAV/MP3/Ogg 音频：最大 `32 MiB`、`600 秒`、`48 kHz`、双声道
  - 静态 TTF/OTF 字体：最大 `8 MiB`、`2 万字形`
- **子进程资源与并发限制**：上传探测、文本编码解析与 FFmpeg 渲染共用固定操作的媒体子进程入口，不含服务凭证；单父进程最多并发 2 项（等待准入最多 3 秒），单次限内存 `512 MiB`、CPU `12 秒`、墙钟 `20 秒`。
- **操作系统隔离**：Linux 部署要求内核支持 **Landlock ABI >= 3** 并安装 `libseccomp2`（后端镜像已内置），子进程禁止新文件写入、网络 Socket 与额外 exec，不自动降级；Windows 仅作开发路径，使用 Job Object 实施 CPU/内存/单进程限制。

</details>

<details>
<summary><strong>对象存储、来源权利与安全回收</strong></summary>

- **存储后端**：支持私有 MinIO/S3（Compose 默认，自动启用桶版本化）与本机私有目录（`ARCLIGHT_ASSET_STORAGE_PATH`）。S3 临时上传签名最长 300 秒，经完成接口完整解码校验并复制至不可覆盖对象后才登记回执。
- **来源与使用权清单**：通过 `GET /api/v1/projects/{project_id}/rights` 查询故事、参考图、音频、音乐与字体的来源与授权声明。
- **安全清理流程**：项目 `Owner` 可通过 `POST /api/v1/projects/{project_id}/storage-cleanups` 扫描指定命名空间生成清理计划，观察 1 小时后逐项执行（24 小时后需重新扫描）。临时上传在签名过期且满 24 小时宽限后可清理；孤立对象保留至少 7 天；终态任务中间物保留至少 24 小时；删除前强制复验全部文件/历史资产引用与 S3 精确 `VersionId`。

</details>

<details>
<summary><strong>媒体调度、队列治理与上下文上限</strong></summary>

- **并发与公平调度**：通过 `ARCLIGHT_MEDIA_EXECUTION_POLICY` 配置供应商/项目并发、暂停指定供应商、超时与指数退避。支持 `INTERACTIVE` 与 `BATCH` 队列（默认 3:1 权重轮转，并发 > 1 时默认保留 1 个交互槽位）。
- **租约与对账**：通过 `ARCLIGHT_MEDIA_LEASE_SECONDS`、`ARCLIGHT_MEDIA_HEARTBEAT_SECONDS`（须小于租约一半）与 `ARCLIGHT_MEDIA_POLL_SECONDS` 控制执行租约与异步轮询；死信可通过 `POST .../generation-jobs/{job_id}/replay` 显式重放。
- **队列排查**：
  - 业务积压：`GET /api/v1/projects/{project_id}/generation-jobs/queue`
  - Redis 队列长度：`docker compose exec redis redis-cli LLEN generation.interactive`
  - Worker 路由核对：`docker compose exec worker-scheduler /app/.venv/bin/celery -A arclight.workers.celery_app:celery_app inspect active_queues`
- **有限任务上下文**：通过 `ARCLIGHT_CONTEXT_LIMITS` 配置（默认 `262144` bytes / `64` 资产 / `100` 故事设定 / 前后 `1` 邻镜 / `5` 历史；硬上限 `524288` bytes / `64` / `100` / `2` / `10`），必需视觉规范与锁定字段绝不静默截断。

</details>

---

## 当前边界

> [!IMPORTANT]
> 本项目适用于本地演示、团队内部创作流验证与持续开发。若计划对外公网部署，请务必：
> 1. 替换所有默认密钥（`ARCLIGHT_JWT_SECRET`、`ARCLIGHT_FILE_GATEWAY_SECRET`、`ARCLIGHT_SERVICE_ENCRYPTION_KEY`、MinIO/PostgreSQL 凭据）并禁用开发令牌；
> 2. 配置 HTTPS TLS 终止、可信代理（`ARCLIGHT_TRUSTED_PROXY_IPS`）、显式 `ARCLIGHT_AUTH_ALLOWED_ORIGINS` 与出站防火墙；
> 3. 使用独立 PostgreSQL 与启用版本化的私有 S3/MinIO，并定期同步备份数据库与凭证主密钥。

---

<div align="center">

<br />

<img src="assets/arclight-mark.svg" width="32" height="32" alt="Arclight" />

<br />

**arclight.** — 面向 AI 漫剧与视觉叙事的多智能体创作平台

<p>
  <a href="PRODUCT.md">产品定位</a> &nbsp;·&nbsp;
  <a href="DESIGN.md">视觉设计规范</a> &nbsp;·&nbsp;
  <a href="fronted/README.md">前端说明</a> &nbsp;·&nbsp;
  <a href="LICENSE">MIT License</a> &nbsp;·&nbsp;
  <a href="#top">回到顶部 ↑</a>
</p>

</div>

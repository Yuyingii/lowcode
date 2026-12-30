# 系统架构（lowcode-mvp）

> 记录日期：2026-12-28
> 接口风格：动作式 HTTP RPC（`POST /api/{module}/{action}`，body 传参）；仅保留 `GET /api` 健康检查。
> 一句话：**schema 是唯一数据源**——同一套 `@lowcode/runtime` 渲染器同时服务浏览器预览、编辑器画布和发布时的 Node SSG。

## 1. 总体架构图

```mermaid
flowchart LR
  subgraph Browser["浏览器 apps/web (React 19 + Vite)"]
    PL["页面列表 / 新建<br/>pages/PageList"]
    ED["编辑器 EditorPage<br/>Canvas · OutlineTree · PropertyPanel<br/>dnd-kit 拖拽 · 撤销重做 · 自动保存"]
    AI["AI 生成弹窗<br/>AiGenerateModal"]
    API["api/client.ts<br/>fetch 封装（PATCH / Publish / AI）"]
    RTB["@lowcode/runtime<br/>renderSchema + registry"]
    ED --> RTB
    PL --> API
    ED --> API
    AI --> API
  end

  subgraph Server["NestJS 服务端 apps/server (:3000)"]
    MAT["MaterialsModule<br/>物料注册 / 版本"]
    PG["PagesModule<br/>Page CRUD + SchemaValidationService"]
    PUB["PublishModule"]
    PC["PublishController<br/>publish / rollback / tasks"]
    PS["PublishService<br/>Redis 锁 + 快照 + 入队"]
    PP["PublishProcessor (BullMQ Worker)<br/>状态机 + SSG + 上传"]
    CMP["PublishCompensationService<br/>@Cron 每分钟补偿"]
    AIM["AiModule<br/>AiService / prompt / llm-client"]
    RDL["RedisLockService<br/>SET NX PX + Lua 释放"]
    STO["StorageService<br/>LocalStorageService"]
    PRIS["PrismaService"]
    RTS["@lowcode/runtime<br/>renderPageHtml (SSG)"]
    PP --> RTS
    PC --> PS
    PS --> RDL
    PS --> PRIS
    PP --> PRIS
    PP --> STO
    CMP --> PRIS
    CMP --> PP
    AIM --> PRIS
    AIM --> PG
    MAT --> PRIS
    PG --> PRIS
  end

  subgraph Infra["基础设施（本机 brew 服务，无 Docker）"]
    DB[("PostgreSQL 16<br/>lowcode_mvp<br/>Material / MaterialVersion<br/>Page / PageVersion / PublishTask")]
    RD[("Redis 8<br/>分布式锁<br/>BullMQ 队列")]
    FS[("本地存储 apps/server/storage<br/>pages/{id}/{v}/index.html + assets<br/>artifacts/{id}/{v}.zip")]
  end

  LLM["LLM API（OpenAI 兼容）<br/>DeepSeek / 通义千问"]

  API -->|"RPC：POST /api/{module}/{action}<br/>material/page/publish/ai<br/>（body JSON）"| Server
  PRIS --> DB
  RDL --> RD
  PS -->|"enqueue publish-page"| RD
  RD -->|"consume"| PP
  STO --> FS
  FS -->|"/artifacts 静态托管"| Browser
  AIM -->|"chat/completions<br/>物料清单注入 prompt"| LLM
```

运行时组成：

- **一个 NestJS 进程**同时包含 HTTP API、BullMQ Worker（`PublishProcessor`）和定时补偿（`@nestjs/schedule`）。
- 开发态：前端 Vite dev server 代理 `/api` 和 `/artifacts` 到 `:3000`。
- 本地生产模式：执行 `pnpm build && pnpm start`，NestJS 在 `:3000` 同源托管 `apps/web/dist`（`/`、`/assets/*`）+ RPC（`/api/*`）+ 发布产物（`/artifacts/*`）。
- **共享包 `@lowcode/runtime`** 被两端引用：浏览器用 `renderSchema` 做画布/预览，Node 发布 Worker 用同一渲染器做 SSG，保证「编辑所见 = 发布产物」。
- **RPC 响应统一包装**：全局 `RpcResponseInterceptor` 包成功响应 `{ code: 0, message: 'ok', data }`（HTTP 200）；全局 `RpcExceptionFilter` 把业务 `RpcException` / 校验异常归一成 `{ code, message, data? }`，HTTP 状态码保留 400/404/409/503 语义。

## 2. 核心链路

### 2.1 编辑与自动保存

```mermaid
sequenceDiagram
  participant U as 用户
  participant E as EditorPage
  participant R as editor-reducer / schema-ops
  participant A as api/client
  participant S as NestJS PagesModule
  participant DB as PostgreSQL

  U->>E: 修改属性 / 拖拽 / 增删节点
  E->>R: dispatch APPLY(nextSchema)
  R-->>E: 新 schema + history 快照
  E-->>U: 画布实时重渲染（dirty 状态）
  Note over E: 1s 防抖（失败 3s 重试）
  E->>A: POST /api/page/update { id, schema }
  A->>S: 更新页面
  S->>S: SchemaValidationService.validate()
  S->>DB: update Page.schemaJson
  S-->>E: 200 → savedSchema = 已保存快照
```

### 2.2 发布状态机

```mermaid
sequenceDiagram
  participant U as 编辑器
  participant C as PublishController/Service
  participant R as Redis
  participant DB as PostgreSQL
  participant Q as BullMQ
  participant W as PublishProcessor
  participant ST as LocalStorage
  participant F as 静态文件

  U->>C: POST /api/page/publish { id }
  C->>R: SET lock:publish:page:{id} NX PX 30s
  alt 拿不到锁 / 已有进行中任务
    C-->>U: 409 Conflict
  else 成功
    C->>C: schema 校验
    C->>DB: 事务：PageVersion(version+1) + PublishTask(pending)
    C->>Q: add publish-page { taskId } (attempts=3, 指数退避)
    C->>R: Lua compare-and-delete 释放锁
    C-->>U: 201 PublishTask
    Q->>W: 消费任务
    W->>DB: pending → building（条件更新）
    W->>W: 读 PageVersion + Page；renderPageHtml(schema) + runtime.css
    W->>ST: putArtifact(index.html, assets/runtime.css)
    ST->>F: 写 pages/{id}/{v}/ + artifacts/{id}/{v}.zip
    W->>DB: building → uploaded（artifactUrl）
    W->>DB: 事务：uploaded → published + Page.publishedVersion/ publishedAt
  end

  Note over DB,R: @Cron 每分钟补偿：pending 超时重入队；building 超时重置+recoveryCount+1（超 3 次标 failed）；uploaded 超时补发布
  Note over U,F: 回滚：POST /api/page/rollback { id, version } → 校验锁/无进行中任务/产物存在 → 切 Page.publishedVersion
```

状态机：

```
pending ──(worker 开始)──→ building ──(SSG+上传)──→ uploaded ──(事务)──→ published
   ↑                          │                        │
   └──(失败重试 / 补偿重置)───┘                        └──(补偿补发布)──→ published
                              └──(重试耗尽 / 恢复超上限)──→ failed
```

### 2.3 AI 受控生成

```mermaid
sequenceDiagram
  participant U as 用户（AiGenerateModal）
  participant A as POST /api/ai/generateSchema
  participant AI as AiService
  participant DB as PostgreSQL
  participant LLM as LLM API
  participant V as SchemaValidationService

  U->>A: { prompt }
  A->>AI: generateSchema(prompt)
  AI->>DB: 查物料列表 + 每个物料 latest version metaJson
  AI->>AI: buildSystemPrompt(物料清单 = AI README)
  loop 最多 3 次
    AI->>LLM: chat/completions (temperature 0.2)
    LLM-->>AI: 文本 / JSON
    AI->>AI: extractJson()
    AI->>V: getErrors(schema)（结构 / 引用 / 存在）
    alt 通过
      AI-->>U: { ok: true, schema, attempts, errors: [] }
    else 不通过
      AI->>LLM: 把校验错误拼回对话重试
    end
  end
  U->>U: 预览 JSON → 应用到画布（走 APPLY，可撤销并自动保存）
```

## 3. 数据模型

```mermaid
erDiagram
  Material ||--o{ MaterialVersion : "versions"
  Page ||--o{ PageVersion : "versions"
  Page ||--o{ PublishTask : "publishTasks"

  Material {
    string id PK
    string code UK
    string name
    string latestVersion
  }
  MaterialVersion {
    string id PK
    string materialId FK
    string version
    json metaJson "props/container 描述"
  }
  Page {
    string id PK
    string name
    json schemaJson "当前草稿"
    int publishedVersion "当前线上版本指针"
    datetime publishedAt
  }
  PageVersion {
    string id PK
    string pageId FK
    int version "页面内自增"
    json schemaJson "发布快照"
  }
  PublishTask {
    string id PK
    string pageId FK
    int version
    enum status "pending/building/uploaded/published/failed"
    string artifactUrl
    string error
    int recoveryCount
  }
```

设计要点：

- **物料 + 版本表**：页面 schema 的 `componentsMap` 锁定 `componentName@version`，物料升级不影响旧页面。
- **页面 + 版本表**：`Page.schemaJson` 是可编辑草稿；每次发布冻结一份 `PageVersion.schemaJson`；回滚仅移动 `Page.publishedVersion` 指针。
- **发布任务表**：`(pageId, version)` 唯一；记录状态、产物 URL、错误与补偿次数，是发布状态机与补偿的依据。

## 4. 关键设计取舍

| 决策 | 原因 |
|---|---|
| 运行时渲染为主，出码放阶段 2 | 活动页生命周期短、运营维护；改渲染器所有页面同时生效；出码适合需长期二次开发/交付源码的场景 |
| 发布时用同一渲染器做 SSG | 编辑预览、C 端和发布产物完全一致；产物是纯静态 `index.html + assets/`，不依赖运行时解析 schema |
| schema/版本存 DB（JSONB），产物只放 HTML/assets | 版本元信息、回滚不依赖解包重建；对齐社区静态产物标准 |
| Redis 锁 + BullMQ + 定时补偿 | 锁防同页面并发发布；队列异步削峰/重试；补偿兜住 Worker 崩溃/卡死留下的中间状态 |
| 本地目录作为 StorageService 实现 | MVP 不依赖 Docker/MinIO；接口抽象后可替换 OSS/S3 |
| AI 受控生成而非自由生成 | 物料清单注入 + 代码层校验 + 错误回灌重试 + 人工预览确认，避免模型臆造组件 |

## 5. 30 秒面试讲法

> 这是一个低代码物料发布平台：物料注册后用 schema 描述页面，前后端共用 `@lowcode/runtime` 渲染器——浏览器里做编辑器画布，Node 里做发布时 SSG，产物是静态 `index.html + assets/`，存在本地存储并对外托管。
> 发布链路是同步接口做 Redis 锁和 schema 校验，事务写 `PageVersion` 快照 + `PublishTask`，再投递 BullMQ 异步构建，状态机 `pending → building → uploaded → published/failed`，配 3 次指数退避重试和每分钟定时补偿，回滚只切 `Page.publishedVersion` 指针。
> 另外做了一个受控 AI 生成：把已注册物料 meta 当 AI README 注入 prompt，模型输出 JSON 后走代码层校验，不通过把错误回灌重试，前端预览确认后才应用到画布。

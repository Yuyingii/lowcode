# lowcode-mvp

低代码物料发布平台（个人项目）— MVP

> 对应计划：`../personal-project-lowcode-mvp.md`
>
> 架构说明：[docs/architecture.md](docs/architecture.md)

## 技术栈

| 层 | 选型 |
|---|---|
| 前端 | React + TypeScript + Vite（`apps/web`） |
| 服务端 | NestJS 12（ESM / nodenext） |
| 数据库 | **PostgreSQL 16** + Prisma 7（`@prisma/adapter-pg`） |
| 缓存 / 锁 | Redis 8 |
| 容器 | ❌ 未用 Docker（本机 brew 服务） |
| 队列 | BullMQ |
| 对象存储 | 本地目录 `storage/`（静态托管 `/artifacts`） |

## 目录

```
lowcode-mvp/
├── apps/
│   ├── server/            NestJS 服务端
│   │   ├── prisma/        schema + migrations
│   │   ├── src/
│   │   │   ├── prisma/    PrismaService
│   │   │   ├── materials/ 物料注册
│   │   │   ├── pages/     页面 + schema 校验
│   │   │   ├── publish/   发布链路（锁 / 队列 / SSG / 补偿 / 回滚）
│   │   │   ├── redis/     Redis 分布式锁
│   │   │   └── storage/   发布产物存储（本地目录 + zip）
│   │   └── .env           DATABASE_URL / REDIS_URL
│   └── web/               React + Vite（页面列表 + 编辑器）
│       └── src/
│           ├── editor/        编辑器（画布 / 大纲树 / 属性面板 / 拖拽 / 自动保存 / 发布）
│           └── pages/         页面列表
├── packages/
│   └── runtime/           共享渲染器（浏览器预览 + Node SSG 共用）
└── pnpm-workspace.yaml
```

## 本地运行

```bash
# 1. 确保 PostgreSQL / Redis 在跑
brew services start postgresql@16
brew services start redis
pg_isready

# 2. 建库（只需一次）
createdb lowcode_mvp

# 3. 安装依赖
pnpm install

# 4. 迁移 + 演示物料（可选，注册 Container / Text / Button@1.1.0）
cd apps/server && npx prisma migrate deploy
cd apps/server && npm run build && npm run seed

# 5. 启动服务端
cd apps/server && npm run build && node dist/main.js
# http://localhost:3000/api

# 6. 启动前端（另开终端）
pnpm --filter web dev
# http://localhost:5173   （/api 代理到 3000）
```

## 本地生产模式（单端口同源）

不需要起 Vite dev server：NestJS 同时托管前端静态页面、RPC API 和发布产物。

```bash
# 在仓库根目录
pnpm install
pnpm build        # 构建 runtime + server + web（web 产物在 apps/web/dist）
pnpm start        # 等价于 cd apps/server && node dist/main.js

# 打开 http://localhost:3000/
#   /                前端页面（apps/web/dist）
#   /api/*           RPC 接口
#   /artifacts/*     发布产物
```

- 依赖前置：PostgreSQL / Redis 运行中，已执行 `prisma migrate deploy`（演示物料用 `npm run seed`）
- 前端产物目录默认按 `apps/server/dist/../../web/dist` 解析，可用 `WEB_DIST_DIR` 环境变量覆盖
- 未构建 `apps/web/dist` 时，服务端仍会正常启动，但只提供 `/api` 与 `/artifacts`

## 数据模型（Prisma）

- `Material` 物料（code / name / latestVersion）
- `MaterialVersion` 物料版本（version / metaJson）
- `Page` 页面（schemaJson）
- `PageVersion` 页面版本快照
- `PublishTask` 发布任务（状态机）

## 已实现

### D1（12-15）物料注册
- `POST /api/material/register` 注册物料版本（幂等）
- `POST /api/material/list` 物料列表（含版本）
- `POST /api/material/detail` `{ code }` 物料详情

### D2（12-16）页面 + schema 校验
- `POST /api/page/create` `{ name, schema }` 创建页面（schema 校验）
- `POST /api/page/list` 页面列表
- `POST /api/page/detail` `{ id }` 页面详情（含版本）
- `POST /api/page/update` `{ id, name?, schema? }` 更新页面

> **接口风格**：动作式 HTTP RPC —— 统一 `POST /api/{module}/{action}`，参数放 JSON body；不提供 REST 路由（仅保留 `GET /api` 健康检查）。
>
> **RPC 响应格式**（成功统一 HTTP 200）：
> ```json
> // 成功
> { "code": 0, "message": "ok", "data": ... }
>
> // 失败：HTTP 状态码保持语义（400 / 404 / 409 / 503），body 带业务错误码
> { "code": 1002, "message": "schema 校验失败", "data": { "errors": [...] } }
> ```
>
> 错误码：`1001` 参数校验失败、`1002` schema 校验失败、`2001` 页面不存在、`2002` 页面版本不存在、`2003` 物料不存在、`2004` 发布任务不存在、`2005` 版本未发布、`2006` 产物不存在、`3001` 发布进行中/状态冲突、`4001` LLM 未配置、`5000` 内部错误。

**校验规则**（`schema-validator.ts`）：
1. 结构：componentsTree 非空、节点 id/componentName 必填、props/children 类型
2. 引用：树里用到的组件必须在 `componentsMap` 声明
3. 存在：componentsMap 里的组件和版本必须已注册

### D3（12-16）C 端渲染器
- `apps/web`：React 19 + Vite 8
- `renderer.tsx`：schema → React（递归渲染 componentsTree）
- `registry.tsx`：组件注册表（Page / Container / Button / Text）
- `App.tsx`：拉页面列表 + 选中页面渲染
- Vite proxy：`/api` → `http://localhost:3000`

### D4（12-20 ~ 12-22）发布链路
- 共享渲染器 `packages/runtime`（`@lowcode/runtime`）：web 预览与 Node SSG 共用
- `POST /api/page/publish` `{ id }`：Redis 锁 → schema 校验 → PageVersion 快照 + PublishTask(pending) → 入队
- BullMQ worker：pending → building → uploaded → published 状态机，失败自动重试（3 次，指数退避）
- SSG：Node 里用同一渲染器生成 `index.html` + `assets/runtime.css`，写入本地存储并打包 zip
- 静态产物托管：`/artifacts/pages/{pageId}/{version}/index.html`
- 补偿扫描（每分钟）：pending 超时重入队、building 超时重置恢复（`recoveryCount` 上限 3）、uploaded 超时补发布
- `POST /api/page/rollback` `{ id, version }`：切回旧版本 `artifactUrl`（加锁 + 拒绝有进行中任务时回滚）
- 查询接口：`POST /api/page/getPublished` `{ id }`、`POST /api/page/listPublishTasks` `{ id }`、`POST /api/publish/getTask` `{ id }`

### D5（12-23）主流编辑器
- 页面列表 + 新建页面 + hash 路由进入编辑器（`#/editor/:id`）
- 三栏布局：组件面板 / 大纲树 + 画布 + 属性面板
- 画布复用 `@lowcode/runtime`：`RenderOptions.nodeProps` / `wrapNode` 注入 `data-lc-node-id` 与拖拽绑定（不改变 SSG 产物）
- 选中联动：点击/悬停画布节点 ↔ 大纲树 ↔ 属性面板，面包屑选择祖先，CSS outline 高亮
- dnd-kit 拖拽：大纲树排序/改父级、画布节点拖动、组件面板拖入画布/大纲树；上移/下移/复制/删除/快捷键
- 属性面板：按物料 `metaJson.props` 自动生成表单（string / number / boolean / enum / JSON 兜底），支持默认值与重置
- 自动保存：1s 防抖 + 状态提示 + 失败 3s 重试 + 离页 flush + `Cmd/Ctrl+S` + 发布前 flush
- 撤销/重做：schema 快照栈（连续输入 800ms 合并）
- 发布 UI：发布按钮 → 轮询任务 → 产物链接；版本历史抽屉 + 回滚；Vite 代理 `/artifacts`
- 物料 meta 支持 `container` 标志（容器判定）；`npm run seed` 注册 Container / Text / Button@1.1.0
- 单元测试：`schema-ops` + `editor-reducer` 17 个

### D6（12-27）AI 受控生成
- `POST /api/ai/generateSchema` `{ prompt }`：自然语言 → schema（OpenAI 兼容接口：DeepSeek / 通义千问）
- system prompt 注入物料清单（code + metaJson = AI README）+ 严格输出约束
- 代码层校验复用 `SchemaValidationService.getErrors()`；不通过把错误喂回模型重试（最多 3 次）
- 前端编辑器「AI 生成」弹窗：输入需求 → 预览 JSON → 应用到画布
- 配置：`LLM_BASE_URL` / `LLM_MODEL` / `LLM_API_KEY`（见 `.env.example`，`.env` 已 gitignore

## 待做

- [x] 页面 schema CRUD
- [x] C 端渲染
- [x] 发布链路（Redis 锁 → MQ → SSG → 打包 zip → 存储 → 状态机 / 补偿 / 回滚）
- [x] 发布链路端到端 demo（前端触发发布 + 产物预览）
- [x] 主流编辑器（大纲树 / 画布 / 属性面板 / 拖拽 / 撤销重做 / 发布回滚 UI）
- [x] AI 受控生成
- [ ] 压测

# lowcode-mvp · AGENTS.md

> 给 coding agent 的项目级约定：README 给人看，这里放 agent 每次动手前必须知道的上下文和约束。
> 上级工作区约定见 `../AGENTS.md`。最后更新：2026-12-28。

## 项目概览

**低代码物料发布平台（个人项目 / MVP）** —— 用来验证对低代码平台的理解，面向面试展示，不是公司项目。

- 计划文档：`personal-project-lowcode-mvp.md`
- 状态总览：`../PROJECT-STATUS.md`
- 协议：`docs/schema-protocol.md`（对齐 LowCodeEngine 最小集）
- 架构：`docs/architecture.md`（总体架构 / 时序 / 数据模型 / 取舍）
- 编辑器方案：`docs/editor-design.md`

核心链路：

```
物料注册 → 页面 schema（唯一数据源）→ 统一渲染器 @lowcode/runtime
→ 编辑器（画布/大纲树/属性面板）→ 发布（Redis 锁 → BullMQ → SSG → zip → 存储）→ 回滚
→ AI 受控生成（物料清单注入 prompt → LLM → 校验 → 重试）
```

## 技术栈

| 层 | 选型 |
|---|---|
| 服务端 | NestJS 12（ESM / nodenext） |
| 数据库 | PostgreSQL 16 + Prisma 7（`@prisma/adapter-pg`） |
| 缓存 / 锁 | Redis 8 + ioredis |
| 队列 | BullMQ + `@nestjs/bullmq` |
| 对象存储 | 本地目录 `apps/server/storage/`（静态托管 `/artifacts`） |
| 前端 | React 19 + Vite 8.4.3 + `@dnd-kit`（`apps/web`） |
| 共享包 | `packages/runtime`（`@lowcode/runtime`，浏览器预览与 Node SSG 共用） |
| 容器 | 不用 Docker（本机 brew 服务） |

## 目录与模块边界

```
apps/server/src/
  ai/          AI 受控生成（controller/service/prompt/llm-client）
  common/rpc/  RPC 响应包装 / 异常过滤 / 业务错误码
  materials/   物料注册（controller/service/dto）
  pages/       页面 CRUD + schema 校验
  publish/     发布链路（锁 / 队列 / SSG / 补偿 / 回滚）
  prisma/      PrismaService（全局模块）
  redis/       Redis 分布式锁
  storage/     发布产物存储（本地目录 + zip）
apps/web/src/
  api/         fetch 封装（唯一请求出口）
  pages/       页面列表 + 新建
  editor/      编辑器 UI 组件与 hooks（EditorPage 只做编排）
  editor/state 纯函数：schema-ops（树操作）、editor-reducer（状态/历史）
packages/runtime/src/   renderer / registry / types / runtime.css
docs/                  schema-protocol.md / editor-design.md
```

硬边界：

- **只允许 `apps/web/src/api/client.ts` 调用 `fetch` / 后端接口**；组件和 hooks 不直接发请求。
- **schema 变更只能通过 `editor/state/schema-ops.ts` 纯函数 + `editor-reducer.ts`**；组件不直接 mutate schema。
- **画布复用 `@lowcode/runtime` 的 `renderSchema`**，不要写第二套渲染器；`renderer` 的 `RenderOptions` 保持向后兼容（不传时 SSG/预览行为不变）。
- **`packages/runtime` 不依赖浏览器专属 API**（它同时跑在 Node SSG）；不要引入 `window` / `document`。
- **服务端分层**：controller 只处理路由/入参/响应；业务在 service；DTO 用 class-validator；Prisma 访问只在 service。
- **跨模块引用走公开导出**，不要深层路径穿透到别的模块内部文件。
- **RPC 响应统一走全局 `RpcResponseInterceptor` / `RpcExceptionFilter`**：成功 `{ code: 0, message: 'ok', data }`（HTTP 200）；失败保持 HTTP 语义状态（400/404/409/503）+ 非 0 业务 `code`；业务抛错用 `RpcException + RpcErrorCode`，不要直接 `throw new Error`。
- **发布产物只放静态产物**：`index.html` + `assets/`；schema / 版本信息留在 DB（`PageVersion` / `PublishTask`）。

## 常用命令

```bash
# 依赖（postinstall 会自动 build @lowcode/runtime）
pnpm install

# 启动依赖（本机 brew）
brew services start postgresql@16
brew services start redis

# 服务端（:3000）
pnpm --filter server build && (cd apps/server && node dist/main.js)
# 或开发模式
pnpm dev:server

# 前端（:5173，/api 与 /artifacts 代理到 :3000）
pnpm --filter web dev
# 如果已有 Vite 进程占着 5173，加 --port 5174 --bypass-lock

# 数据库迁移 / 演示物料
cd apps/server && npx prisma migrate deploy
pnpm --filter server build && (cd apps/server && npm run seed)

# 本地生产模式（Nest 同源托管前端 + API + artifacts，单端口 :3000）
pnpm build && pnpm start

# 构建 / 检查 / 测试
pnpm build:runtime
pnpm --filter server build
pnpm --filter server lint
pnpm --filter server test
pnpm --filter web build
pnpm --filter web test
```

- 数据库：`lowcode_mvp`（PostgreSQL 16）；环境变量在 `apps/server/.env`（已 gitignore），模板见 `apps/server/.env.example`。
- LLM 配置：`LLM_BASE_URL` / `LLM_MODEL` / `LLM_API_KEY`；测试 AI 逻辑优先用本地 mock，不要默认打真实 LLM。

## 代码约束

### 文件规模（硬上限）

- 手写源码（`.ts` / `.tsx` / `.css` / `.mjs`）单文件 **≤ 300 行**，包括测试文件。
- 例外：`apps/server/src/generated/`（Prisma 生成代码）、`prisma/migrations/`（SQL 迁移）、`docs/`、lockfile。
- 超限时**按职责拆分**，不要按行数机械切割：
  - 页面/大组件 → 拆成 UI 组件 + `useXxx` hooks + 工具函数（参考 `EditorPage.tsx` 拆分）
  - 样式 → 按领域拆到 `src/styles/*.css`，由 `src/styles.css` 统一 `@import`
  - 后端 service 过大 → 抽纯函数/子 service，补单测
- 拆分后保持单一入口、导出清晰；不要为了行数制造无意义透传文件。

### 原子化与模块化

- **一个组件一个文件**，单一职责；可复用逻辑抽 hook 或纯函数，不复制粘贴。
- **纯逻辑与 UI 分离**：树操作、状态 reducer、DnD 落点计算、DnD 事件转换等都放纯函数/独立 hook，便于单测（当前 `editor/state/*.test.ts`、`editor/dnd-utils.ts`）。
- **EditorPage 只做编排**：组合 hooks 与布局组件，不把业务规则堆进页面组件。
- **服务端**：controller 薄、service 厚；外部依赖（Prisma、Redis、存储、LLM）可注入/mock；错误类型具体（`NotFound` / `Conflict` / `BadRequest`）。
- **命名**：函数用动词（`buildCatalog` / `resolveDropTarget` / `useAutosave`）；布尔用 `is/has/can`；常量用 UPPER_SNAKE。
- **注释**：只写非显而易见的约束、不变量、取舍（为什么这么做）；不要复述代码；注释用中文或英文均可，保持一致。

### TypeScript

- `strict` 开启；避免 `any`（第三方事件数据等边界处可用，但尽快收窄）；类型优先从 `src/types.ts` / `@lowcode/runtime` 复用。
- 不引入不必要的新依赖；加依赖前先确认现有能力不足（当前前端用原生 `fetch`，不引入 axios）。

## 测试与验收

- 纯函数/状态逻辑必须配 vitest 单测；新增功能同步补测试（当前：后端 28 个、前端 17 个）。
- 修改 schema 校验/AI 校验等公共逻辑，要覆盖「合法 + 非法」两类用例。
- 编辑器类 UI 改动至少跑一次手动验收（画布选中/属性修改/自动保存/发布/回滚），并保证：
  - `pnpm --filter server build && pnpm --filter server lint && pnpm --filter server test`
  - `pnpm --filter web build && pnpm --filter web test`
- 服务端改动后不要忘记 Prisma 迁移（`npx prisma migrate deploy`）和 `npm run seed`（演示物料）。

## 提交与协作

- **未获明确授权前不要 git commit / push / 改分支 / 重写历史**；按用户指令操作。
- 提交信息使用 Conventional Commits 风格：`feat(server): ...` / `fix(web): ...` / `docs: ...`。
- 每完成一个阶段，更新 `README.md`「已实现」清单和 `../PROJECT-STATUS.md`。
- 不提交 `.env`、`LLM_API_KEY`、`storage/` 产物、`dist/`、`node_modules/`。
- 改代码前先看 `git status`；不要覆盖用户未提交的改动（包括已 staged 的改动）。

## 安全与禁止项

- 不打印/不提交任何密钥；`.env` 只留在本地。
- 测试/演示不要调用真实付费 LLM（用 mock 或本地假数据）；不要批量请求外部服务。
- 不执行破坏性命令（删除数据库/文件、`git reset --hard`、force push 等），除非用户明确确认。
- 不修改 `apps/server/storage/` 历史产物或用户测试数据，除非任务要求；需要清理时先确认。
- 服务端不信任 AI/用户输入：schema 必须经过代码层校验（结构 + 引用 + 物料存在 + 受控约束）后才可保存/发布。
- 不绕过既有发布状态机/锁/补偿逻辑；修改需同步检查测试与回滚路径。

## 关键决策（已定）

| 项 | 结论 |
|---|---|
| 渲染方案 | 运行时渲染为主（schema + renderer）；出码放阶段 2 对比 |
| 发布 | 发布时用同一个渲染器在 Node 预渲染（SSG）→ 产物 |
| 发布产物 | zip 只有静态产物：`index.html` + `assets/`（对齐社区） |
| schema / 版本 | 在 DB：`PageVersion.schemaJson`、`PublishTask` |
| 回滚 | 切回旧的 `artifactUrl`（不解包重建） |
| 数据库 | PostgreSQL（JSONB 存 schema） |
| OSS 路径 | `pages/{pageId}/{version}/index.html` |
| 容器判定 | 物料 `metaJson.container`（对齐 LCE isContainer 思想），Page 根节点恒为容器 |
| 编辑器 | 不做自由画布/出码/数据源绑定；dnd-kit 拖拽 + 自动保存 + 显式发布 |
| AI 受控生成 | 物料清单注入 prompt → LLM JSON → 代码层校验 → 错误回喂重试（≤3 次）→ 预览后应用 |
| 接口风格 | 动作式 HTTP RPC：统一 `POST /api/{module}/{action}`，参数放 JSON body；响应统一 `{ code, message, data }`，成功 HTTP 200 + `code=0`，失败保持 HTTP 状态 + 非 0 业务错误码（2026-12-28 定） |

## 当前进度（截至 2026-12-28）

- ✅ **D1** 物料注册 API（幂等）+ 5 张表
- ✅ **D2** Page CRUD + schema 校验（结构 / 引用 / 存在）
- ✅ **D3** C 端渲染器（schema → React）+ 预览页
- ✅ **D4 发布链路**：Redis 锁 → BullMQ → SSG 预渲染 → 本地存储 + zip → 状态机 / 重试 / 补偿 / 回滚
- ✅ **D5 主流编辑器**：三栏布局 + 画布选中联动 + dnd-kit 拖拽 + 属性面板 + 自动保存 + 撤销/重做 + 发布/版本回滚 UI
- ✅ **D6 AI 受控生成**：`POST /api/ai/generateSchema` + 编辑器 AI 弹窗（预览 → 应用到画布）

## 待做（D7 起）

- [ ] D7 压测（发布链路 P50 / P99 / QPS）
- [ ] D6 收尾：AI 校验补强（props 白名单/类型、唯一 Page 根、容器 children 约束）、`extractJson`/重试单测、50 次生成成功率统计
- [ ] 阶段 2：最小出码（schema → tsx）对比

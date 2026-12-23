# lowcode-mvp

低代码物料发布平台（个人项目）— MVP

> 对应计划：`../personal-project-lowcode-mvp.md`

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
│   └── web/               React + Vite（C 端渲染器）
│       └── src/
│           └── App.tsx        页面列表 + 预览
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

# 4. 迁移
cd apps/server && npx prisma migrate deploy

# 5. 启动服务端
cd apps/server && npm run build && node dist/main.js
# http://localhost:3000/api

# 6. 启动前端（另开终端）
pnpm --filter web dev
# http://localhost:5173   （/api 代理到 3000）
```

## 数据模型（Prisma）

- `Material` 物料（code / name / latestVersion）
- `MaterialVersion` 物料版本（version / metaJson）
- `Page` 页面（schemaJson）
- `PageVersion` 页面版本快照
- `PublishTask` 发布任务（状态机）

## 已实现

### D1（12-15）物料注册
- `POST /api/materials` 注册物料版本（幂等）
- `GET  /api/materials` 物料列表（含版本）
- `GET  /api/materials/:code` 物料详情

### D2（12-16）页面 + schema 校验
- `POST /api/pages` 创建页面（schema 校验）
- `GET  /api/pages` 页面列表
- `GET  /api/pages/:id` 页面详情（含版本）
- `PUT  /api/pages/:id` 更新页面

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
- `POST /api/pages/:id/publish`：Redis 锁 → schema 校验 → PageVersion 快照 + PublishTask(pending) → 入队
- BullMQ worker：pending → building → uploaded → published 状态机，失败自动重试（3 次，指数退避）
- SSG：Node 里用同一渲染器生成 `index.html` + `assets/runtime.css`，写入本地存储并打包 zip
- 静态产物托管：`/artifacts/pages/{pageId}/{version}/index.html`
- 补偿扫描（每分钟）：pending 超时重入队、building 超时重置恢复（`recoveryCount` 上限 3）、uploaded 超时补发布
- `POST /api/pages/:id/rollback/:version`：切回旧版本 `artifactUrl`（加锁 + 拒绝有进行中任务时回滚）
- 查询接口：`GET /api/pages/:id/published`、`GET /api/pages/:id/publish-tasks`、`GET /api/publish-tasks/:id`

## 待做

- [x] 页面 schema CRUD
- [x] C 端渲染
- [x] 发布链路（Redis 锁 → MQ → SSG → 打包 zip → 存储 → 状态机 / 补偿 / 回滚）
- [ ] 发布链路端到端 demo（前端触发发布 + 产物预览，随编辑器 UI 一起）
- [ ] 主流编辑器（大纲树 / 画布 / 属性面板 / 拖拽 / 撤销重做 / 发布回滚 UI）
- [ ] AI 受控生成
- [ ] 压测

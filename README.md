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
| 队列 | BullMQ（待接入） |
| 对象存储 | MinIO / 本地目录（待接入） |

## 目录

```
lowcode-mvp/
├── apps/
│   ├── server/            NestJS 服务端
│   │   ├── prisma/        schema + migrations
│   │   ├── src/
│   │   │   ├── prisma/    PrismaService
│   │   │   ├── materials/ 物料注册
│   │   │   └── pages/     页面 + schema 校验
│   │   └── .env           DATABASE_URL
│   └── web/               React + Vite（C 端渲染器）
│       └── src/
│           ├── renderer.tsx   schema → React
│           ├── registry.tsx   组件注册表
│           └── App.tsx        页面列表 + 预览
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

## 待做

- [x] 页面 schema CRUD
- [x] C 端渲染
- [ ] 最简编辑器（树 + 属性面板）
- [ ] 发布链路（Redis 锁 → MQ → 打包 zip → 上传 → 状态机）
- [ ] AI 受控生成
- [ ] 压测

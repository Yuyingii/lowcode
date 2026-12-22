# lowcode-mvp · AGENTS.md

> 项目维度约定（2026-12-16 记录）。
> 上级工作区约定见 `../AGENTS.md`。

## 这是什么项目

**低代码物料发布平台（个人项目 / MVP）** —— 用来验证对低代码平台的理解。

- 目标：给面试用的「个人项目」，不是公司项目
- 计划文档：`../personal-project-lowcode-mvp.md`
- 状态总览：`../PROJECT-STATUS.md`

## 技术栈

| 层 | 选型 |
|---|---|
| 服务端 | NestJS 12（ESM / nodenext） |
| 数据库 | **PostgreSQL 16** + Prisma 7（`@prisma/adapter-pg`） |
| 缓存 / 锁 | Redis 8 |
| 队列 | BullMQ（待接入） |
| 前端 | React 19 + Vite 8.4.3（`apps/web`） |
| 容器 | ❌ 不用 Docker（本机 brew 服务） |

## 目录

```
apps/server/src/
  prisma/     PrismaService
  materials/  物料注册 API
  pages/      页面 CRUD + schema 校验
apps/web/src/
  renderer.tsx   schema → React（递归）
  registry.tsx   组件注册表
  App.tsx        页面列表 + 预览
docs/schema-protocol.md   schema 协议（对齐 LowCodeEngine）
```

## 当前进度（截至 2026-12-16）

- ✅ **D1** 物料注册 API（幂等）+ 5 张表
- ✅ **D2** Page CRUD + schema 校验（结构 / 引用 / 存在）
- ✅ **D3** C 端渲染器（schema → React）+ 预览页

## 待做（D4 起）

- [ ] **D4 发布链路**：Redis 锁 → BullMQ → 预渲染 HTML → zip → 上传 → 状态机
- [ ] D5 最简编辑器（树 + 属性面板）
- [ ] D6 AI 受控生成
- [ ] D7 压测
- [ ] 阶段 2：最小出码（schema → tsx）

## 关键决策（已定）

| 项 | 结论 |
|---|---|
| 渲染方案 | **运行时渲染**为主（schema + renderer）；出码放阶段 2 对比 |
| 发布 | 发布时用**同一个渲染器**在 Node 预渲染（SSG）→ 产物 |
| **发布产物** | **zip 只有静态产物**：`index.html` + `assets/`（对齐社区） |
| schema / 版本 | **在 DB**：`PageVersion.schemaJson`、`PublishTask` |
| 回滚 | 切回旧的 `artifactUrl`（不用解包重建） |
| 数据库 | PostgreSQL（和公司一致；JSONB 存 schema） |
| OSS 路径 | `pages/{pageId}/{version}/index.html` |

## 运行

```bash
# 服务端（:3000）
cd apps/server && npm run build && node dist/main.js

# 前端（:5173，/api 代理到 3000）
pnpm --filter web dev
```

- 数据库：`lowcode_mvp`（PostgreSQL 16）
- 启动依赖：`brew services start postgresql@16` + `brew services start redis`

## 规范

- 每完成一个阶段，更新 `README.md` 的「已实现」清单
- 提交前跑一遍 `npm run build`

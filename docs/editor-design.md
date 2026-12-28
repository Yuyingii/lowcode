# 编辑器技术方案（D5）

> 状态：已实现并验收（2026-12-23）
> 目标：社区高频功能的「主流编辑器」最小完整版；不做自由画布 / 出码 / 数据源绑定。

---

## 1. 范围

### P0（必做）

- 三栏布局：组件/大纲（左）+ 画布（中）+ 属性面板（右）+ 顶部工具栏
- 选中联动：大纲树 ↔ 画布 ↔ 属性面板，单向数据流
- 节点操作：新增（组件面板）、删除、复制、上移/下移
- 拖拽（`@dnd-kit`）：大纲树排序/改父级 + 画布节点拖动 + 组件面板拖入画布
- 属性面板：按物料 `metaJson.props` 自动生成表单（string / number / boolean / enum）
- 自动保存：防抖 1s + 保存状态 + 离页 flush + `Cmd/Ctrl+S` 立即保存 + 发布前 flush
- 撤销/重做：schema 快照栈（`Cmd/Ctrl+Z` / `Shift+Cmd/Ctrl+Z`）
- 发布 UI：发布按钮 → 轮询任务状态 → 产物链接；发布历史列表 + 回滚
- 快捷键：Delete 删除、`Cmd/Ctrl+D` 复制

### P1（时间允许）

- Schema JSON 源码视图
- 设备宽度预览（全部 / 375 / 768）

### 不做

- 自由画布（绝对定位 / resize / 吸附参考线）
- 出码、多页路由、数据源/事件绑定、协同、权限、主题体系、插件体系

---

## 2. 总体架构

**唯一数据源：`PageSchema`。** 所有编辑都是「生成新的 schema」，视图全部从 schema 派生。

```
EditorPage
├── EditorTopbar       页面名 / 撤销重做 / 保存 / 设备切换 / 发布 / 版本历史
├── ComponentPanel     已注册物料列表 → 点击添加
├── OutlineTree        componentsTree 递归展示（P1 拖拽）
├── Canvas             renderSchema(schema, registry, renderOptions)
├── PropertyPanel      按选中节点 + 物料 meta 生成表单
└── VersionDrawer      发布任务 / 产物链接 / 回滚
```

目录规划（`apps/web/src/`）：

```
api/client.ts               fetch 封装（pages / materials / publish）
editor/
  EditorPage.tsx
  state/
    schema-ops.ts           纯函数：树查找/增删/复制/移动/改 props
    editor-reducer.ts       reducer + history（撤销/重做/合并连续输入）
    schema-ops.test.ts
    editor-reducer.test.ts
  OutlineTree.tsx
  Canvas.tsx
  PropertyPanel.tsx
  ComponentPanel.tsx
  VersionDrawer.tsx
  editor.css
pages/PageList.tsx          现有页面列表（选页进入编辑器）
App.tsx                     hash 路由：#/ → 列表，#/editor/:pageId → 编辑器
```

路由不引入 `react-router`，用 `hashchange` + state 足够（刷新可回到编辑页）。

---

## 3. 状态模型

```ts
interface EditorState {
  page: PageRecord;            // id / name
  schema: PageSchema;          // 当前草稿（唯一数据源）
  savedSchema: PageSchema;     // 最近一次保存成功的引用（用于 dirty 判断）
  selectedId: string | null;
  hoveredId: string | null;
  past: PageSchema[];          // 撤销栈
  future: PageSchema[];        // 重做栈
  saving: boolean;
  meta: MaterialRecord[];      // POST /api/material/list 结果（版本 + props 描述）
  error: string | null;
  lastHistoryKey?: string;     // 连续输入合并用
  lastHistoryAt?: number;
}
```

- **不可变更新**：`schema-ops` 返回新对象（只复制改动路径）。
- **dirty**：`schema !== savedSchema`（未变化时返回旧引用，引用对比即可，无需序列化）。
- **选中状态独立于 schema**：不进历史栈。
- **撤销/重做**：每次可合并的 mutation 前把当前 `schema` 压入 `past`；连续编辑同一
  节点同一 prop（500ms 内）不重复压栈，避免一个字一个撤销点。
- **选中失效**：撤销/删除后若 `selectedId` 不在树里，自动清空或回退到父/根。

---

## 4. schema 操作层（`schema-ops.ts`）

全部是纯函数，先写单测再接入 UI：

```ts
findNode(schema, id): { node, parent, index, path } | null
updateNodeProps(schema, id, patch): PageSchema       // patch 合并
setNodeProp(schema, id, name, value): PageSchema
insertNode(schema, parentId, node, index?): PageSchema
removeNode(schema, id): PageSchema                    // 根节点不可删
moveNode(schema, id, parentId, index): PageSchema     // 防环：不能移到自身/后代
duplicateNode(schema, id): { schema, newId }          // 递归重新生成 id
createNode(componentName, meta, existingIds): SchemaNode
ensureComponentMap(schema, material): PageSchema      // 添加节点时自动补 componentsMap
```

关键约束：

- **id 全局唯一**：新建用 `crypto.randomUUID().slice(0, 8)` 并查重；复制时整棵子树重生成 id。
- **根节点 Page**：不可删除、不可拖走；可选中查看（属性面板显示只读说明）。
- **防环**：`moveNode` 目标父节点在待移动子树内则拒绝。
- **默认 props**：添加节点时按物料 meta 的 `default` 填充。
- **componentsMap 同步**：添加节点时若组件名未声明，自动补 `{ componentName, package: '@lowcode/materials', version: material.latestVersion }`；删除节点不清理（保持简单且合法）。
- **容器判定**：物料 `metaJson.container?: boolean`（默认 false）；`Page` 根节点特殊视为容器。后端 `MaterialMetaDto` 同步加字段 + seed `Container` 标 `true`。

---

## 5. 画布方案（重点）

### 5.1 复用同一渲染器，而不是写第二套

画布直接用 `@lowcode/runtime` 的 `renderSchema(schema, registry)`，保证「编辑所见 = 预览 = SSG 产物」。为支持选中/悬停，给渲染器加一个**可选、向后兼容**的第三参数：

```ts
// packages/runtime/src/renderer.tsx
export interface RenderOptions {
  /** 附加到每个组件根元素上的 props（编辑器注入 data-lc-node-id / class） */
  nodeProps?: (node: SchemaNode) => Record<string, unknown> | undefined;
}

export function renderNode(node, registry, options?: RenderOptions): ReactNode
export function renderSchema(schema, registry, options?: RenderOptions): ReactNode
```

不传 `options` 时行为与现在完全一致（C 端预览、Node SSG 不受影响）。

### 5.2 如何把节点标记挂到 DOM 上

两种做法对比：

| 方案 | 问题 |
|---|---|
| 渲染器外包一层 `<div data-node-id>` | 多一层 DOM，破坏布局（inline / flex 子项会变），不是真所见即所得 |
| **组件根元素透传 `data-*` / `className`（采用）** | 需要内置组件合并 className + 透传 rest props |

具体改动：

1. `renderNode` 把 `options.nodeProps(node)` 合并进 `createElement` 的 props（放在 schema props 之后，防止被覆盖）。
2. `packages/runtime/src/registry.tsx` 的 4 个内置组件改为「合并 className + 透传 rest props」到根元素：
   - `Page` → `<main className="page ..." data-lc-node-id>`
   - `Container` → `<section ...>`
   - `Button` → `<button className="btn btn-{type} ..." ...>`
   - `Text` → `<span ...>`
3. 编辑器调用：

```tsx
renderSchema(schema, registry, {
  nodeProps: (node) => ({
    'data-lc-node-id': node.id,
    className: cls(
      'lc-node',
      node.id === selectedId && 'lc-selected',
      node.id === hoveredId && 'lc-hovered',
    ),
  }),
});
```

> 约束：只有透传 props 到根元素的组件支持画布选中；内置 4 个组件已满足。若未来接第三方物料不兼容，再在物料适配层包 wrapper。

### 5.3 选中 / 悬停交互

- **事件委托**：`Canvas` 根节点监听 `onClick` / `onMouseOver` / `onMouseLeave`：
  - `const el = (e.target as Element).closest('[data-lc-node-id]')`
  - 取 `el.dataset.lcNodeId` → 派发 `select(id)` / `hover(id)`
  - 点空白处（没有 closest）→ 取消选中
- **高亮**：CSS outline（不改变盒模型尺寸，不影响布局）：
  ```css
  .lc-hovered { outline: 1px dashed #1677ff; outline-offset: 1px; }
  .lc-selected { outline: 2px solid #1677ff; outline-offset: 2px; }
  ```
- **嵌套点击语义**：点击选中最深层节点；要选父级用大纲树，或在画布顶部显示**面包屑路径**（`Page / Container / Button`）点击切换。
- **快捷键**：`Esc` 取消选中；`Delete/Backspace` 删除选中（非根）；`Cmd/Ctrl+D` 复制。
- **选中同步**：`selectedId` 变化只触发一次渲染，大纲树 / 画布 / 属性面板全部从同一状态派生。

### 5.4 为什么不 iframe

- 轻量 MVP 不需要样式隔离；直接渲染在页面内更简单，截图/样式调试方便；
- 选中事件、滚动、尺寸测量都在同一 document，省掉 postMessage 通信；
- 用 `.canvas-frame` 限制宽度做设备预览即可。若后续要隔离全局样式再考虑 iframe。

---

## 6. 大纲树

- 递归渲染 `componentsTree`：缩进 + 组件名 + 节点 id（小字）；点击 `select(id)`。
- 选中项高亮，与画布双向一致（实际是单向：都读 `selectedId`）。
- 节点 hover 显示操作按钮：上移 / 下移 / 复制 / 删除（根节点禁用删除/移动）。
- 拖拽（P0）：`@dnd-kit/core` + `@dnd-kit/sortable`；大纲树行 droppable，落点按指针在目标行的位置
  分为「之前 / 内部（容器）/ 之后」，拖拽结束统一调用 `moveNode`；目标为自身/后代时忽略并保持原状。

## 7. 属性面板

- 取选中节点：`componentName` → 用 `componentsMap` 里的 `version`（或 `latestVersion`）找到对应 `MaterialVersion.metaJson.props`。
- 按 `type` 生成控件：
  | type | 控件 |
  |---|---|
  | `string` | text input |
  | `number` | number input（非法值不写回） |
  | `boolean` | checkbox |
  | `enum`（带 `options`） | select |
  | 其他/未知 | textarea（JSON 解析后写回） |
- 每个 prop 显示标题/描述；提供「重置为默认值」；修改即时写入 schema（画布实时重渲染），连续输入合并历史。
- 根节点 `Page` 无物料 meta：显示只读信息（id / componentName / 子节点数）。

## 8. 组件面板

- 加载 `POST /api/material/list`，显示物料列表（`name` / `code` / `latestVersion`）。
- 点击物料 → `createNode` → 插入到**当前选中节点**（若选中节点是容器）或选中节点的父级/根容器末尾；选中新节点。
- 需要补齐演示物料数据：当前 DB 只有 `Button`，D5 开工先注册 `Container`、`Text`（带 props meta），必要时加 seed 脚本。
- P1：从面板拖到画布（落点命中最近 `[data-lc-node-id]` 容器）。

## 9. 保存 / 发布 / 版本回滚

- **保存**：`POST /api/page/update`，body `{ id, schema }`；成功后 `savedSchema = schema`；失败展示后端 `errors`（带 path）。
- **发布**：顶部按钮：
  1. 若 dirty 先保存（保存失败则中止）；
  2. `POST /api/page/publish` `{ id }` → 拿到 task；
  3. 每 500ms 轮询 `POST /api/publish/getTask` `{ id: taskId }` 直到 `published` / `failed`；
  4. `published` → 展示产物链接（`<a href={artifactUrl} target="_blank">`），并刷新版本列表。
  5. 409（并发发布中）、500 等错误以 toast/横幅展示。
- **版本历史抽屉**：`POST /api/page/listPublishTasks` `{ id }` 列表（version / status / createdAt / artifactUrl）；`published` 版本提供「回滚」按钮 → `POST /api/page/rollback` `{ id, version }` → 刷新。
- **初始化**：进入编辑器 `POST /api/page/detail` `{ id }` + `POST /api/material/list`。

## 10. 测试计划

- **单测**（vitest，纯逻辑无 DOM）：
  - `schema-ops`：find / updateProps / insert / remove（根不可删）/ duplicate（id 全唯一）/ move（防环、越界修正）/ ensureComponentMap
  - `editor-reducer`：撤销 / 重做 / 新操作清空 future / 连续输入合并 / dirty 判定
- **手动验收**：
  1. 打开页面 → 大纲树渲染正确
  2. 点树/画布节点 → 三处选中同步 + 高亮
  3. 加 Button/Container → 改 props → 画布实时更新
  4. 复制/删除/上下移 → 树与画布一致
  5. 撤销/重做（含连续输入合并）
  6. 保存 → 刷新页面仍存在；非法 schema 保存有错误提示
  7. 发布 → 轮询到 published → 打开产物链接；版本列表 + 回滚
- 构建检查：`pnpm --filter @lowcode/runtime build`（改 runtime 后）→ `pnpm --filter web build` → 后端 build/test 不回归。

## 11. 实施顺序（时间盒）

| 步骤 | 内容 | 预计 |
|---|---|---|
| 1 | runtime 小改：`RenderOptions.nodeProps` + registry 组件透传/className 合并 | 0.5h |
| 2 | `schema-ops.ts` + reducer/history + 单测 | 0.5–1d |
| 3 | App 路由拆页 + 编辑器三栏骨架 + 数据加载 | 0.5d |
| 4 | 画布选中/悬停/面包屑 + 大纲树联动 | 0.5–1d |
| 5 | 属性面板 + 组件面板（含 seed Container/Text） | 1d |
| 6 | 保存 + 撤销重做 + 快捷键 | 0.5d |
| 7 | 发布 UI + 版本抽屉 + 回滚 | 0.5d |
| 8 | P1：dnd-kit 树拖拽 / JSON 视图 / 设备预览 | 1–2d |

---

## 12. 已确认决策（2026-12-23）

1. **容器判定**：物料 meta 加 `container?: boolean`（对齐 LCE 的 `configure.component.isContainer` 思想）；改 `MaterialMetaDto` + 注册 `Container`/`Text` 演示物料；`Page` 根节点特殊视为容器。
2. **拖拽**：一步到位直接上 `@dnd-kit`，纳入 P0：大纲树拖拽（排序/改父级）+ 画布节点拖动 + 组件面板拖入画布。
3. **保存**：草稿自动保存（防抖 1s + 状态提示 + 离页 flush + `Cmd/Ctrl+S` + 发布前 flush）；发布仍是显式动作。

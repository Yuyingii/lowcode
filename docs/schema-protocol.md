# Schema 协议（最小版 · 对齐 LowCodeEngine）

> 参考：[LowCodeEngine 搭建协议规范](https://lowcode-engine.cn/site/docs/specs/lowcode-spec)
> 原则：**照它的架构思想，不引入它的引擎代码。**

---

## 1. 顶层结构（我们的最小版）

```json
{
  "version": "1.0.0",
  "componentsMap": [
    { "componentName": "Button", "package": "@lowcode/materials", "version": "1.0.0" }
  ],
  "componentsTree": [
    {
      "id": "page-root",
      "componentName": "Page",
      "props": {},
      "children": [
        {
          "id": "n-1",
          "componentName": "Button",
          "props": { "text": "立即参与", "type": "primary" },
          "children": []
        }
      ]
    }
  ]
}
```

| 字段 | 对应 LCE 协议 | 我们的说明 |
|---|---|---|
| `version` | 协议版本号 | 固定 `1.0.0` |
| `componentsMap` | 组件映射关系 | **组件名 → package + version**（版本在这里） |
| `componentsTree` | 组件树 | 根节点是 `Page`，children 递归 |

**⚠️ 和你公司平台的一个区别**：你说公司是「节点上带 version」；LCE 是**版本放在 `componentsMap`**（组件名 → 版本），节点只写 `componentName`。我们按 LCE 来——这样「版本锁定」也是在 componentsMap 这一层。

---

## 2. 组件树节点

```json
{ "id": "n-1", "componentName": "Button", "props": { "text": "立即参与" }, "children": [] }
```

| 字段 | 说明 |
|---|---|
| `id` | 页面内唯一，编辑时选中它、拖拽排序用 |
| `componentName` | 必须是已注册的物料 |
| `props` | 传给组件的属性（JSON） |
| `children` | 子节点数组（容器组件才有） |

**渲染逻辑（一句话）：**
> 遍历 `componentsTree` → 用 `componentName` 去 `componentsMap` 查组件 + 版本 →
> 传入 `props` → 递归渲染 `children`。

---

## 3. 物料 meta（`MaterialVersion.metaJson`）

```json
{
  "title": "按钮",
  "description": "通用按钮组件",
  "props": [
    { "name": "text", "title": "文案", "type": "string", "default": "按钮" },
    { "name": "type", "title": "类型", "type": "enum", "options": ["primary", "default"], "default": "default" }
  ]
}
```

> `props` 定义既是**属性面板的表单来源**，也是 **AI 生成 schema 时的知识**（你的 `AI README`）。

---

## 4. 哪些做、哪些不做

### ✅ 采用（照 LCE 协议）
- `version` / `componentsMap` / `componentsTree`
- 节点：`id` / `componentName` / `props` / `children`
- 物料 meta：`title` / `props`（类型、默认值、选项）

### ❌ 暂不做（LCE 有，我们省略）
- `utils` / `i18n` / `constants` / `css` / `dataSource` / `router` / `pages`（多页）
- **出码模块**（schema → 源码）
- 插件体系 / setter 体系 / 完整画布
- 事件绑定 / 数据绑定（`JSExpression` / `JSFunction`）

### ✨ 我们额外加（社区引擎不管的）
- **发布链路**：加锁 / 状态机 / 幂等 / 重试 / 补偿
- **AI 受控生成**：白名单 + JSON Schema 校验 + 重试 + 人工确认

---

## 5. 面试可用的说法

> 「schema 结构参考了阿里 LowCodeEngine 的搭建协议：`componentsTree` 递归描述组件树，
> `componentsMap` 记录组件名到 package + version 的映射。我按最小集实现了渲染模块，
> 没做出码模块，因为我们的页面是运行时渲染。」

**这句话证明你调研过业界方案，而不是闭门造车。**

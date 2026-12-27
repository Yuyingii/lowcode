import type { ComponentType, ReactElement, ReactNode } from 'react';
import { createElement } from 'react';
import type { PageSchema, SchemaNode } from './types.js';

export type ComponentRegistry = Record<string, ComponentType<any>>;

export interface RenderOptions {
  /**
   * 附加到每个组件元素上的 props（编辑器注入 data-lc-node-id / className）。
   * 合并顺序在 schema props 之后，避免被页面 props 覆盖。
   */
  nodeProps?: (node: SchemaNode) => Record<string, unknown> | undefined;
  /**
   * 包裹节点元素（编辑器用 cloneElement 绑定拖拽 ref/listeners，不增加额外 DOM）。
   * 返回值需带 key。
   */
  wrapNode?: (node: SchemaNode, element: ReactElement) => ReactNode;
}

/**
 * schema → React
 * 核心：遍历 componentsTree，用 componentName 去 registry 里找组件，
 * 传入 props，递归渲染 children。
 */
export function renderNode(
  node: SchemaNode,
  registry: ComponentRegistry,
  options?: RenderOptions,
): ReactNode {
  const Component = registry[node.componentName];
  if (!Component) {
    return (
      <div key={node.id} style={{ color: 'red', padding: 8 }}>
        未注册组件：{node.componentName}
      </div>
    );
  }
  const children = (node.children ?? []).map((child) =>
    renderNode(child, registry, options),
  );
  const element = createElement(
    Component,
    {
      key: node.id,
      ...(node.props ?? {}),
      ...(options?.nodeProps?.(node) ?? {}),
    },
    ...children,
  );
  return options?.wrapNode ? options.wrapNode(node, element) : element;
}

export function renderSchema(
  schema: PageSchema,
  registry: ComponentRegistry,
  options?: RenderOptions,
): ReactNode {
  const root = schema.componentsTree?.[0];
  if (!root) return null;
  return renderNode(root, registry, options);
}

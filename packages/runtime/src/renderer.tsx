import type { ComponentType, ReactNode } from 'react';
import { createElement } from 'react';
import type { PageSchema, SchemaNode } from './types.js';

export type ComponentRegistry = Record<string, ComponentType<any>>;

/**
 * schema → React
 * 核心：遍历 componentsTree，用 componentName 去 registry 里找组件，
 * 传入 props，递归渲染 children。
 */
export function renderNode(
  node: SchemaNode,
  registry: ComponentRegistry,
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
    renderNode(child, registry),
  );
  return createElement(
    Component,
    { key: node.id, ...(node.props ?? {}) },
    ...children,
  );
}

export function renderSchema(
  schema: PageSchema,
  registry: ComponentRegistry,
): ReactNode {
  const root = schema.componentsTree?.[0];
  if (!root) return null;
  return renderNode(root, registry);
}

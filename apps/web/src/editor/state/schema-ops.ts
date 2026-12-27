import type { PageSchema, SchemaNode } from '../../types';

export interface NodeLocation {
  node: SchemaNode;
  parent: SchemaNode | null;
  index: number;
  /** 从根到当前节点的 id 路径 */
  path: string[];
}

function findInNode(
  node: SchemaNode,
  id: string,
  parent: SchemaNode | null,
  index: number,
  ancestors: string[],
): NodeLocation | null {
  const path = [...ancestors, node.id];
  if (node.id === id) return { node, parent, index, path };
  const children = node.children ?? [];
  for (let i = 0; i < children.length; i++) {
    const found = findInNode(children[i], id, node, i, path);
    if (found) return found;
  }
  return null;
}

export function findNodePath(schema: PageSchema, id: string): NodeLocation | null {
  const tree = schema.componentsTree ?? [];
  for (let i = 0; i < tree.length; i++) {
    const found = findInNode(tree[i], id, null, i, []);
    if (found) return found;
  }
  return null;
}

/** 返回从根节点到目标节点的节点链（面包屑用） */
export function findPathNodes(schema: PageSchema, id: string): SchemaNode[] {
  const loc = findNodePath(schema, id);
  if (!loc) return [];
  const nodes: SchemaNode[] = [];
  for (const pathId of loc.path) {
    const node = findNodePath(schema, pathId)?.node;
    if (node) nodes.push(node);
  }
  return nodes;
}

export function getRoot(schema: PageSchema): SchemaNode | null {
  return schema.componentsTree?.[0] ?? null;
}

export function collectNodeIds(schema: PageSchema): Set<string> {
  const ids = new Set<string>();
  const walk = (node: SchemaNode) => {
    ids.add(node.id);
    (node.children ?? []).forEach(walk);
  };
  (schema.componentsTree ?? []).forEach(walk);
  return ids;
}

export function collectNodes(schema: PageSchema): SchemaNode[] {
  const nodes: SchemaNode[] = [];
  const walk = (node: SchemaNode) => {
    nodes.push(node);
    (node.children ?? []).forEach(walk);
  };
  (schema.componentsTree ?? []).forEach(walk);
  return nodes;
}

function cloneSchema(schema: PageSchema): PageSchema {
  return structuredClone(schema);
}

export function createNodeId(existingIds: Set<string>): string {
  let id: string;
  do {
    id = `n_${Math.random().toString(36).slice(2, 7)}`;
  } while (existingIds.has(id));
  return id;
}

export function defaultProps(
  metaProps?: { name: string; default?: unknown }[],
): Record<string, unknown> {
  const props: Record<string, unknown> = {};
  for (const prop of metaProps ?? []) {
    if (prop.default !== undefined) props[prop.name] = prop.default;
  }
  return props;
}

export function createNode(
  componentName: string,
  metaProps: { name: string; default?: unknown }[] | undefined,
  existingIds: Set<string>,
): SchemaNode {
  return {
    id: createNodeId(existingIds),
    componentName,
    props: defaultProps(metaProps),
    children: [],
  };
}

/** 添加节点时自动补 componentsMap（版本锁定到物料 latestVersion） */
export function ensureComponentMap(
  schema: PageSchema,
  componentName: string,
  version: string,
): PageSchema {
  const map = schema.componentsMap ?? [];
  if (map.some((item) => item.componentName === componentName)) return schema;
  return {
    ...schema,
    componentsMap: [
      ...map,
      { componentName, package: '@lowcode/materials', version },
    ],
  };
}

export function insertNode(
  schema: PageSchema,
  parentId: string | null,
  node: SchemaNode,
  index?: number,
): PageSchema {
  const next = cloneSchema(schema);
  if (parentId === null) {
    const tree = next.componentsTree ?? (next.componentsTree = []);
    const at =
      index === undefined ? tree.length : clamp(index, 0, tree.length);
    tree.splice(at, 0, node);
    return next;
  }
  const loc = findNodePath(next, parentId);
  if (!loc) return schema;
  const children = loc.node.children ?? (loc.node.children = []);
  const at =
    index === undefined ? children.length : clamp(index, 0, children.length);
  children.splice(at, 0, node);
  return next;
}

export function removeNode(schema: PageSchema, id: string): PageSchema {
  const next = cloneSchema(schema);
  const loc = findNodePath(next, id);
  if (!loc || !loc.parent) return schema; // 根节点不可删
  loc.parent.children!.splice(loc.index, 1);
  return next;
}

export function updateNodeProps(
  schema: PageSchema,
  id: string,
  patch: Record<string, unknown>,
): PageSchema {
  const next = cloneSchema(schema);
  const loc = findNodePath(next, id);
  if (!loc) return schema;
  loc.node.props = { ...(loc.node.props ?? {}), ...patch };
  return next;
}

export function setNodeProp(
  schema: PageSchema,
  id: string,
  propName: string,
  value: unknown,
): PageSchema {
  const next = cloneSchema(schema);
  const loc = findNodePath(next, id);
  if (!loc) return schema;
  const props = { ...(loc.node.props ?? {}) };
  if (value === undefined) delete props[propName];
  else props[propName] = value;
  loc.node.props = props;
  return next;
}

export function duplicateNode(
  schema: PageSchema,
  id: string,
): { schema: PageSchema; newId: string } | null {
  const next = cloneSchema(schema);
  const loc = findNodePath(next, id);
  if (!loc || !loc.parent) return null;
  const existing = collectNodeIds(next);
  const copyNode = (node: SchemaNode): SchemaNode => {
    const newId = createNodeId(existing);
    existing.add(newId);
    return {
      ...structuredClone(node),
      id: newId,
      children: (node.children ?? []).map(copyNode),
    };
  };
  const copy = copyNode(loc.node);
  loc.parent.children!.splice(loc.index + 1, 0, copy);
  return { schema: next, newId: copy.id };
}

/** candidateId 是否在 ancestorId 的子树里（包含自身） */
export function isInSubtree(
  schema: PageSchema,
  ancestorId: string,
  candidateId: string,
): boolean {
  const loc = findNodePath(schema, candidateId);
  return !!loc && loc.path.includes(ancestorId);
}

export function canContain(
  node: SchemaNode,
  isContainerComponent: (componentName: string) => boolean,
): boolean {
  return node.componentName === 'Page' || isContainerComponent(node.componentName);
}

export function moveNode(
  schema: PageSchema,
  id: string,
  targetParentId: string,
  targetIndex: number,
): PageSchema {
  const source = findNodePath(schema, id);
  if (!source || !source.parent) return schema; // 根节点不可移动
  if (isInSubtree(schema, id, targetParentId)) return schema; // 不能移入自身/后代
  const targetInSource = findNodePath(schema, targetParentId);
  if (!targetInSource) return schema;

  const next = cloneSchema(schema);
  const moving = findNodePath(next, id)!;
  const targetParent = findNodePath(next, targetParentId)!.node;
  const oldParent = moving.parent!;
  const oldIndex = moving.index;

  const [moved] = oldParent.children!.splice(oldIndex, 1);
  const children =
    targetParent.children ?? (targetParent.children = []);
  let insertAt = clamp(targetIndex, 0, children.length);
  if (oldParent === targetParent && oldIndex < targetIndex) {
    insertAt = clamp(targetIndex - 1, 0, children.length);
  }
  children.splice(insertAt, 0, moved);
  return next;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

export interface FlatTreeItem {
  node: SchemaNode;
  depth: number;
  parentId: string | null;
  index: number;
}

/** 先序遍历扁平化（大纲树 / 拖拽落点计算用） */
export function flattenTree(schema: PageSchema): FlatTreeItem[] {
  const items: FlatTreeItem[] = [];
  const walk = (
    node: SchemaNode,
    depth: number,
    parentId: string | null,
    index: number,
  ) => {
    items.push({ node, depth, parentId, index });
    (node.children ?? []).forEach((child, i) =>
      walk(child, depth + 1, node.id, i),
    );
  };
  (schema.componentsTree ?? []).forEach((root, i) => walk(root, 0, null, i));
  return items;
}

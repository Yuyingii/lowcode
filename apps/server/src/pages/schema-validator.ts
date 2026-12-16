export interface SchemaNode {
  id: string;
  componentName: string;
  props?: Record<string, unknown>;
  children?: SchemaNode[];
}

export interface ComponentMapItem {
  componentName: string;
  package?: string;
  version?: string;
}

export interface PageSchema {
  version?: string;
  componentsMap?: ComponentMapItem[];
  componentsTree?: SchemaNode[];
}

export interface SchemaError {
  path: string;
  message: string;
}

export function isPageSchema(value: unknown): value is PageSchema {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

/** 结构校验：不看数据库，只检查 schema 自身的形状 */
export function validateSchemaStructure(schema: unknown): SchemaError[] {
  const errors: SchemaError[] = [];
  if (!isPageSchema(schema)) {
    errors.push({ path: '', message: 'schema 必须是一个对象' });
    return errors;
  }

  if (!Array.isArray(schema.componentsTree) || schema.componentsTree.length === 0) {
    errors.push({ path: 'componentsTree', message: 'componentsTree 必须是非空数组' });
    return errors;
  }
  if (schema.componentsMap !== undefined && !Array.isArray(schema.componentsMap)) {
    errors.push({ path: 'componentsMap', message: 'componentsMap 必须是数组' });
  }

  const ids = new Set<string>();
  const walk = (node: unknown, path: string) => {
    if (!node || typeof node !== 'object' || Array.isArray(node)) {
      errors.push({ path, message: '节点必须是对象' });
      return;
    }
    const n = node as SchemaNode;
    if (typeof n.id !== 'string' || !n.id) {
      errors.push({ path: `${path}.id`, message: 'id 必填' });
    } else if (ids.has(n.id)) {
      errors.push({ path: `${path}.id`, message: `id 重复: ${n.id}` });
    } else {
      ids.add(n.id);
    }
    if (typeof n.componentName !== 'string' || !n.componentName) {
      errors.push({ path: `${path}.componentName`, message: 'componentName 必填' });
    }
    if (
      n.props !== undefined &&
      (typeof n.props !== 'object' || n.props === null || Array.isArray(n.props))
    ) {
      errors.push({ path: `${path}.props`, message: 'props 必须是对象' });
    }
    if (n.children !== undefined) {
      if (!Array.isArray(n.children)) {
        errors.push({ path: `${path}.children`, message: 'children 必须是数组' });
      } else {
        n.children.forEach((c, i) => walk(c, `${path}.children[${i}]`));
      }
    }
  };

  schema.componentsTree.forEach((n, i) => walk(n, `componentsTree[${i}]`));
  return errors;
}

/** 收集页面里出现过的组件名（排除根节点 Page） */
export function collectUsedComponents(schema: PageSchema): { name: string; path: string }[] {
  const used: { name: string; path: string }[] = [];
  const walk = (node: SchemaNode, path: string) => {
    if (node.componentName && node.componentName !== 'Page') {
      used.push({ name: node.componentName, path });
    }
    (node.children ?? []).forEach((c, i) => walk(c, `${path}.children[${i}]`));
  };
  (schema.componentsTree ?? []).forEach((n, i) => walk(n, `componentsTree[${i}]`));
  return used;
}

import { describe, expect, it } from 'vitest';
import type { PageSchema } from '../../types';
import {
  canContain,
  collectNodeIds,
  createNode,
  duplicateNode,
  ensureComponentMap,
  findNodePath,
  findPathNodes,
  insertNode,
  isInSubtree,
  moveNode,
  removeNode,
  setNodeProp,
  updateNodeProps,
} from './schema-ops';

function baseSchema(): PageSchema {
  return {
    version: '1.0.0',
    componentsMap: [
      { componentName: 'Button', package: '@lowcode/materials', version: '1.0.0' },
    ],
    componentsTree: [
      {
        id: 'root',
        componentName: 'Page',
        props: {},
        children: [
          {
            id: 'container-1',
            componentName: 'Container',
            props: {},
            children: [
              { id: 'btn-1', componentName: 'Button', props: { text: 'A' }, children: [] },
              { id: 'btn-2', componentName: 'Button', props: { text: 'B' }, children: [] },
            ],
          },
          { id: 'text-1', componentName: 'Text', props: { text: 'hello' }, children: [] },
        ],
      },
    ],
  };
}

describe('schema-ops', () => {
  it('findNodePath 返回节点、父节点、索引和路径', () => {
    const loc = findNodePath(baseSchema(), 'btn-2');
    expect(loc?.node.props).toEqual({ text: 'B' });
    expect(loc?.parent?.id).toBe('container-1');
    expect(loc?.index).toBe(1);
    expect(loc?.path).toEqual(['root', 'container-1', 'btn-2']);
    expect(findPathNodes(baseSchema(), 'btn-2').map((n) => n.id)).toEqual([
      'root',
      'container-1',
      'btn-2',
    ]);
  });

  it('createNode 填充默认 props 且 id 不重复', () => {
    const schema = baseSchema();
    const ids = collectNodeIds(schema);
    const node = createNode(
      'Button',
      [{ name: 'text', default: '按钮' }, { name: 'type' }],
      ids,
    );
    expect(ids.has(node.id)).toBe(false);
    expect(node.props).toEqual({ text: '按钮' });
    expect(node.children).toEqual([]);
  });

  it('insertNode 插入到指定容器和索引', () => {
    const schema = baseSchema();
    const node = { id: 'new-1', componentName: 'Button', props: {}, children: [] };
    const next = insertNode(schema, 'container-1', node, 1);
    const children = findNodePath(next, 'container-1')!.node.children!;
    expect(children.map((n) => n.id)).toEqual(['btn-1', 'new-1', 'btn-2']);
    // 原 schema 不被修改
    expect(findNodePath(schema, 'container-1')!.node.children!.map((n) => n.id)).toEqual([
      'btn-1',
      'btn-2',
    ]);
  });

  it('removeNode 删除普通节点，但根节点不可删', () => {
    const schema = baseSchema();
    expect(findNodePath(removeNode(schema, 'btn-1'), 'btn-1')).toBeNull();
    expect(removeNode(schema, 'root')).toBe(schema);
  });

  it('setNodeProp / updateNodeProps 修改 props，undefined 表示删除', () => {
    const schema = baseSchema();
    const updated = updateNodeProps(schema, 'btn-1', { type: 'primary' });
    expect(findNodePath(updated, 'btn-1')!.node.props).toEqual({
      text: 'A',
      type: 'primary',
    });
    const removed = setNodeProp(updated, 'btn-1', 'type', undefined);
    expect(findNodePath(removed, 'btn-1')!.node.props).toEqual({ text: 'A' });
  });

  it('duplicateNode 复制子树并重新生成所有 id', () => {
    const schema = baseSchema();
    const result = duplicateNode(schema, 'container-1')!;
    expect(result).not.toBeNull();
    const loc = findNodePath(result.schema, result.newId)!;
    expect(loc.parent?.id).toBe('root');
    expect(loc.node.children?.map((n) => n.id)).not.toContain('btn-1');
    expect(loc.node.children).toHaveLength(2);
    expect(new Set(collectNodeIds(result.schema)).size).toBe(
      collectNodeIds(result.schema).size,
    );
  });

  it('moveNode 同父节点内调整顺序', () => {
    const schema = baseSchema();
    // btn-1 移到 btn-2 之后（目标 index 2）
    const moved = moveNode(schema, 'btn-1', 'container-1', 2);
    expect(
      findNodePath(moved, 'container-1')!.node.children!.map((n) => n.id),
    ).toEqual(['btn-2', 'btn-1']);
  });

  it('moveNode 跨容器移动', () => {
    const schema = baseSchema();
    const moved = moveNode(schema, 'btn-1', 'root', 2);
    expect(
      findNodePath(moved, 'root')!.node.children!.map((n) => n.id),
    ).toEqual(['container-1', 'text-1', 'btn-1']);
  });

  it('moveNode 拒绝移动到自身/后代，拒绝移动根节点', () => {
    const schema = baseSchema();
    expect(moveNode(schema, 'container-1', 'container-1', 0)).toBe(schema);
    expect(moveNode(schema, 'container-1', 'btn-1', 0)).toBe(schema);
    expect(moveNode(schema, 'root', 'container-1', 0)).toBe(schema);
    expect(isInSubtree(schema, 'container-1', 'btn-1')).toBe(true);
    expect(isInSubtree(schema, 'container-1', 'text-1')).toBe(false);
  });

  it('ensureComponentMap 只在未声明时追加', () => {
    const schema = baseSchema();
    expect(ensureComponentMap(schema, 'Button', '2.0.0')).toBe(schema);
    const next = ensureComponentMap(schema, 'Text', '1.0.0');
    expect(next.componentsMap).toContainEqual({
      componentName: 'Text',
      package: '@lowcode/materials',
      version: '1.0.0',
    });
  });

  it('canContain 根 Page 总是容器，其余看物料声明', () => {
    const schema = baseSchema();
    const isContainer = (name: string) => name === 'Container';
    expect(canContain(findNodePath(schema, 'root')!.node, isContainer)).toBe(true);
    expect(
      canContain(findNodePath(schema, 'container-1')!.node, isContainer),
    ).toBe(true);
    expect(canContain(findNodePath(schema, 'btn-1')!.node, isContainer)).toBe(
      false,
    );
  });
});

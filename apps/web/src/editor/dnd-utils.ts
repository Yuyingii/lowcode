import type { DragEndEvent } from '@dnd-kit/core';
import type { PageSchema } from '../types';
import { canContain, findNodePath } from './state/schema-ops';

export interface DropTarget {
  parentId: string;
  index: number;
}

export function getDragPointer(
  event: DragEndEvent,
): { x: number; y: number } | null {
  const activator = event.activatorEvent as any;
  let x: number | null = null;
  let y: number | null = null;
  if (activator) {
    if (typeof activator.clientX === 'number') {
      x = activator.clientX;
      y = activator.clientY;
    } else if (activator.touches?.[0]) {
      x = activator.touches[0].clientX;
      y = activator.touches[0].clientY;
    }
  }
  if (x === null || y === null) {
    const rect = event.active.rect.current.translated;
    if (!rect) return null;
    return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
  }
  return { x: x + event.delta.x, y: y + event.delta.y };
}

export function findCanvasTargetAt(
  x: number,
  y: number,
): { nodeId: string; ratio: number } | null {
  const els = document.elementsFromPoint(x, y);
  for (const el of els) {
    const host = el.closest?.('[data-lc-node-id]') ?? null;
    if (!host) continue;
    const nodeId = host.getAttribute('data-lc-node-id');
    if (!nodeId) continue;
    const rect = host.getBoundingClientRect();
    const ratio = rect.height > 0 ? (y - rect.top) / rect.height : 0.5;
    return { nodeId, ratio };
  }
  return null;
}

/**
 * 把「拖到某节点的某位置」换算成目标父容器 + 插入索引。
 * ratio 是指针在目标节点矩形内的纵向位置（0~1）。
 * 索引语义：原 children 数组中的插入位置（moveNode 内部会处理同父节点移除后的偏移）。
 */
export function resolveDropTarget(
  schema: PageSchema,
  targetNodeId: string,
  ratio: number,
  isContainer: (componentName: string) => boolean,
): DropTarget | null {
  const loc = findNodePath(schema, targetNodeId);
  if (!loc) return null;
  if (loc.parent === null) {
    return { parentId: loc.node.id, index: (loc.node.children ?? []).length };
  }
  const container = canContain(loc.node, isContainer);
  const position: 'before' | 'inside' | 'after' = container
    ? ratio < 0.3
      ? 'before'
      : ratio > 0.7
        ? 'after'
        : 'inside'
    : ratio < 0.5
      ? 'before'
      : 'after';

  if (position === 'inside') {
    return { parentId: loc.node.id, index: (loc.node.children ?? []).length };
  }
  if (!loc.parent || !canContain(loc.parent, isContainer)) return null;
  return {
    parentId: loc.parent.id,
    index: position === 'before' ? loc.index : loc.index + 1,
  };
}

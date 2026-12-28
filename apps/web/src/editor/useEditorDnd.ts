import { useCallback, useState } from 'react';
import {
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
} from '@dnd-kit/core';
import type { MaterialRecord, PageSchema } from '../types';
import {
  findCanvasTargetAt,
  getDragPointer,
  resolveDropTarget,
  type DropTarget,
} from './dnd-utils';
import { componentLabel, isContainerComponent } from './material-meta';
import type { EditorState } from './state/editor-reducer';
import {
  canContain,
  findNodePath,
  getRoot,
  isInSubtree,
  moveNode,
} from './state/schema-ops';

interface UseEditorDndArgs {
  latestRef: { current: EditorState };
  materialsRef: { current: MaterialRecord[] };
  addComponentAt: (
    componentName: string,
    parentIdOverride?: string,
    index?: number,
  ) => void;
  apply: (
    next: PageSchema,
    opts?: { selectedId?: string | null; historyKey?: string },
  ) => void;
}

export function useEditorDnd({
  latestRef,
  materialsRef,
  addComponentAt,
  apply,
}: UseEditorDndArgs) {
  const [activeDragLabel, setActiveDragLabel] = useState<string | null>(null);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
  );

  const handleDragStart = useCallback(
    (event: DragStartEvent) => {
      const data = event.active.data.current as any;
      if (!data) return;
      if (data.kind === 'material') {
        setActiveDragLabel(
          `+ ${componentLabel(materialsRef.current, data.componentName)}`,
        );
      } else if (data.kind === 'node') {
        const node = findNodePath(
          latestRef.current.schema,
          data.nodeId as string,
        )?.node;
        setActiveDragLabel(
          node
            ? componentLabel(materialsRef.current, node.componentName)
            : '节点',
        );
      }
    },
    [latestRef, materialsRef],
  );

  const handleDragEnd = useCallback(
    (event: DragEndEvent) => {
      setActiveDragLabel(null);
      const data = event.active.data.current as any;
      if (!data) return;
      const currentSchema = latestRef.current.schema;
      const mats = materialsRef.current;
      const isContainer = (name: string) => isContainerComponent(mats, name);
      const pointer = getDragPointer(event);
      const over = event.over;
      const draggedNodeId =
        data.kind === 'node' ? (data.nodeId as string) : null;

      function resolveFromOver(): DropTarget | null {
        if (!over) return null;
        const overData = over.data.current as any;
        const overId = String(over.id);
        if (overData?.kind === 'canvas' || overId === 'canvas-surface') {
          if (pointer) {
            const hit = findCanvasTargetAt(pointer.x, pointer.y);
            if (hit) {
              if (
                draggedNodeId &&
                (hit.nodeId === draggedNodeId ||
                  isInSubtree(currentSchema, draggedNodeId, hit.nodeId))
              ) {
                return null;
              }
              return resolveDropTarget(
                currentSchema,
                hit.nodeId,
                hit.ratio,
                isContainer,
              );
            }
          }
          const root = getRoot(currentSchema);
          if (!root) return null;
          return { parentId: root.id, index: (root.children ?? []).length };
        }
        if (overId.startsWith('outline:')) {
          const targetNodeId = overId.slice('outline:'.length);
          if (
            draggedNodeId &&
            (targetNodeId === draggedNodeId ||
              isInSubtree(currentSchema, draggedNodeId, targetNodeId))
          ) {
            return null;
          }
          const rect = over.rect;
          const ratio =
            pointer && rect.height > 0
              ? (pointer.y - rect.top) / rect.height
              : 0.5;
          return resolveDropTarget(
            currentSchema,
            targetNodeId,
            ratio,
            isContainer,
          );
        }
        return null;
      }

      if (data.kind === 'node') {
        const target = resolveFromOver();
        if (!target) return;
        const parentNode = findNodePath(currentSchema, target.parentId)?.node;
        if (!parentNode || !canContain(parentNode, isContainer)) return;
        const next = moveNode(
          currentSchema,
          draggedNodeId!,
          target.parentId,
          target.index,
        );
        if (next !== currentSchema) {
          apply(next, { selectedId: draggedNodeId });
        }
        return;
      }

      if (data.kind === 'material') {
        const target = resolveFromOver();
        if (!target) return;
        addComponentAt(
          data.componentName as string,
          target.parentId,
          target.index,
        );
      }
    },
    [addComponentAt, apply, latestRef, materialsRef],
  );

  const cancelDrag = useCallback(() => setActiveDragLabel(null), []);

  return {
    sensors,
    activeDragLabel,
    handleDragStart,
    handleDragEnd,
    cancelDrag,
  };
}

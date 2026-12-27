import { cloneElement, useRef, type ReactElement } from 'react';
import { useDndMonitor, useDraggable, useDroppable } from '@dnd-kit/core';
import { registry, renderSchema } from '@lowcode/runtime';
import type { MaterialRecord, PageSchema, SchemaNode } from '../types';
import { findMaterial } from './material-meta';
import { findPathNodes, getRoot } from './state/schema-ops';

export type DeviceMode = 'full' | 'mobile' | 'tablet';

interface CanvasProps {
  schema: PageSchema;
  selectedId: string | null;
  hoveredId: string | null;
  materials: MaterialRecord[];
  device: DeviceMode;
  onSelect: (id: string | null) => void;
  onHover: (id: string | null) => void;
}

interface CanvasNodeProps {
  node: SchemaNode;
  element: ReactElement;
}

/**
 * 绑定拖拽能力到节点真实 DOM（cloneElement 注入 ref/listeners，不增加包裹层）。
 * 依赖 registry 组件透传 rest props / ref 到根元素。
 */
function CanvasNode({ node, element }: CanvasNodeProps) {
  const { setNodeRef, listeners } = useDraggable({
    id: `canvas:${node.id}`,
    data: { kind: 'node', nodeId: node.id, source: 'canvas' },
  });

  return cloneElement(element, {
    ref: setNodeRef,
    ...(listeners ?? {}),
  } as Record<string, unknown>);
}

export default function Canvas({
  schema,
  selectedId,
  hoveredId,
  materials,
  device,
  onSelect,
  onHover,
}: CanvasProps) {
  const suppressClickUntil = useRef(0);
  const { setNodeRef: setDropRef, isOver } = useDroppable({
    id: 'canvas-surface',
    data: { kind: 'canvas' },
  });

  useDndMonitor({
    onDragEnd() {
      suppressClickUntil.current = performance.now() + 200;
    },
    onDragCancel() {
      suppressClickUntil.current = performance.now() + 200;
    },
  });

  const rootId = getRoot(schema)?.id ?? null;
  const content = renderSchema(schema, registry, {
    nodeProps: (node) => ({
      'data-lc-node-id': node.id,
      className: [
        'lc-node',
        node.id === selectedId ? 'lc-selected' : '',
        node.id === hoveredId ? 'lc-hovered' : '',
      ]
        .filter(Boolean)
        .join(' '),
    }),
    wrapNode: (node, element) =>
      node.id === rootId ? (
        element
      ) : (
        <CanvasNode key={node.id} node={node} element={element} />
      ),
  });

  const pathNodes = selectedId ? findPathNodes(schema, selectedId) : [];

  function handleClick(e: React.MouseEvent) {
    if (performance.now() < suppressClickUntil.current) return;
    const el = (e.target as Element).closest?.('[data-lc-node-id]');
    onSelect(el?.getAttribute('data-lc-node-id') ?? null);
  }

  function handleMouseOver(e: React.MouseEvent) {
    const el = (e.target as Element).closest?.('[data-lc-node-id]');
    const id = el?.getAttribute('data-lc-node-id') ?? null;
    onHover(id);
  }

  return (
    <div className="canvas-area">
      <div className="canvas-breadcrumb">
        {pathNodes.length > 0 ? (
          pathNodes.map((node, i) => (
            <span key={node.id} className="crumb-item">
              {i > 0 && <span className="crumb-sep">/</span>}
              <button
                type="button"
                className={node.id === selectedId ? 'active' : ''}
                onClick={() => onSelect(node.id)}
              >
                {findMaterial(materials, node.componentName)?.name ??
                  node.componentName}
              </button>
            </span>
          ))
        ) : (
          <span className="crumb-empty">未选中节点</span>
        )}
      </div>

      <div
        ref={setDropRef}
        className={`canvas-surface device-${device}${
          isOver ? ' drop-active' : ''
        }`}
        onClick={handleClick}
        onMouseOver={handleMouseOver}
        onMouseLeave={() => onHover(null)}
      >
        <div className="canvas-frame">
          {content ?? <div className="canvas-empty">页面还没有内容</div>}
        </div>
      </div>
    </div>
  );
}

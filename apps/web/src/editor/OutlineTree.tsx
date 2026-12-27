import { useRef } from 'react';
import { useDndMonitor } from '@dnd-kit/core';
import {
  SortableContext,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import type { MaterialRecord, PageSchema } from '../types';
import { componentLabel } from './material-meta';
import { flattenTree, type FlatTreeItem } from './state/schema-ops';

interface OutlineTreeProps {
  schema: PageSchema;
  selectedId: string | null;
  hoveredId: string | null;
  materials: MaterialRecord[];
  onSelect: (id: string) => void;
  onHover: (id: string | null) => void;
  onDelete: (id: string) => void;
  onDuplicate: (id: string) => void;
  onMove: (id: string, direction: -1 | 1) => void;
}

interface OutlineRowProps {
  item: FlatTreeItem;
  selected: boolean;
  hovered: boolean;
  materials: MaterialRecord[];
  onSelect: (id: string) => void;
  onHover: (id: string | null) => void;
  onDelete: (id: string) => void;
  onDuplicate: (id: string) => void;
  onMove: (id: string, direction: -1 | 1) => void;
}

function OutlineRow({
  item,
  selected,
  hovered,
  materials,
  onSelect,
  onHover,
  onDelete,
  onDuplicate,
  onMove,
}: OutlineRowProps) {
  const { node, depth, parentId, index } = item;
  const isRoot = parentId === null;
  const { setNodeRef, listeners, isDragging } = useSortable({
    id: `outline:${node.id}`,
    data: { kind: 'node', nodeId: node.id, source: 'outline' },
  });

  return (
    <div
      ref={setNodeRef}
      className={`outline-row${selected ? ' selected' : ''}${
        hovered ? ' hovered' : ''
      }${isDragging ? ' dragging' : ''}`}
      style={{ paddingLeft: 8 + depth * 16 }}
      onClick={() => onSelect(node.id)}
      onMouseEnter={() => onHover(node.id)}
      onMouseLeave={() => onHover(null)}
    >
      {isRoot ? (
        <span className="outline-drag placeholder">•</span>
      ) : (
        <button
          type="button"
          className="outline-drag"
          title="拖动调整位置"
          aria-label={`拖动 ${node.id}`}
          {...listeners}
        >
          ⠿
        </button>
      )}
      <span className="outline-name">
        {isRoot ? 'Page' : componentLabel(materials, node.componentName)}
      </span>
      <span className="outline-id">{shortId(node.id)}</span>
      {!isRoot && (
        <span className="outline-actions">
          <button
            type="button"
            title="上移"
            disabled={index === 0}
            onClick={(e) => {
              e.stopPropagation();
              onMove(node.id, -1);
            }}
          >
            ↑
          </button>
          <button
            type="button"
            title="下移"
            onClick={(e) => {
              e.stopPropagation();
              onMove(node.id, 1);
            }}
          >
            ↓
          </button>
          <button
            type="button"
            title="复制"
            onClick={(e) => {
              e.stopPropagation();
              onDuplicate(node.id);
            }}
          >
            ⧉
          </button>
          <button
            type="button"
            title="删除"
            onClick={(e) => {
              e.stopPropagation();
              onDelete(node.id);
            }}
          >
            ✕
          </button>
        </span>
      )}
    </div>
  );
}

function shortId(id: string): string {
  return id.length > 10 ? `${id.slice(0, 8)}…` : id;
}

export default function OutlineTree({
  schema,
  selectedId,
  hoveredId,
  materials,
  onSelect,
  onHover,
  onDelete,
  onDuplicate,
  onMove,
}: OutlineTreeProps) {
  const items = flattenTree(schema);
  const suppressClickUntil = useRef(0);

  useDndMonitor({
    onDragEnd() {
      suppressClickUntil.current = performance.now() + 200;
    },
    onDragCancel() {
      suppressClickUntil.current = performance.now() + 200;
    },
  });

  return (
    <section className="panel-section outline-section">
      <h3 className="panel-title">大纲树</h3>
      <div className="outline-tree">
        <SortableContext
          items={items.map((item) => `outline:${item.node.id}`)}
          strategy={verticalListSortingStrategy}
        >
          {items.map((item) => (
            <div
              key={item.node.id}
              onClickCapture={(e) => {
                if (performance.now() < suppressClickUntil.current) {
                  e.stopPropagation();
                }
              }}
            >
              <OutlineRow
                item={item}
                selected={item.node.id === selectedId}
                hovered={item.node.id === hoveredId}
                materials={materials}
                onSelect={onSelect}
                onHover={onHover}
                onDelete={onDelete}
                onDuplicate={onDuplicate}
                onMove={onMove}
              />
            </div>
          ))}
        </SortableContext>
        {items.length === 0 && <p className="empty-hint">页面还没有节点</p>}
      </div>
    </section>
  );
}

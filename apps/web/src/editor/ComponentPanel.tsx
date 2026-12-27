import { useDraggable } from '@dnd-kit/core';
import type { MaterialRecord } from '../types';
import { latestMaterialMeta } from './material-meta';

interface ComponentPanelProps {
  materials: MaterialRecord[];
  onAdd: (componentName: string) => void;
}

interface MaterialItemProps {
  material: MaterialRecord;
  onAdd: (componentName: string) => void;
}

function MaterialItem({ material, onAdd }: MaterialItemProps) {
  const meta = latestMaterialMeta(material);
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: `material:${material.code}`,
    data: { kind: 'material', componentName: material.code },
  });

  return (
    <div
      ref={setNodeRef}
      className={`component-item${isDragging ? ' dragging' : ''}`}
    >
      <button
        type="button"
        className="drag-handle"
        aria-label={`拖动 ${material.name}`}
        {...attributes}
        {...listeners}
      >
        ⠿
      </button>
      <button
        type="button"
        className="component-main"
        onClick={() => onAdd(material.code)}
        title={`点击添加到当前选中容器`}
      >
        <span className="component-name">
          {material.name}
          {meta?.container && <em className="tag">容器</em>}
        </span>
        <span className="component-code">
          {material.code}@{material.latestVersion}
        </span>
      </button>
    </div>
  );
}

export default function ComponentPanel({
  materials,
  onAdd,
}: ComponentPanelProps) {
  return (
    <section className="panel-section">
      <h3 className="panel-title">组件</h3>
      <p className="panel-hint">点击添加到选中容器，或拖到画布 / 大纲树上</p>
      <div className="component-list">
        {materials.length === 0 && (
          <p className="empty-hint">暂无已注册物料</p>
        )}
        {materials.map((material) => (
          <MaterialItem
            key={material.code}
            material={material}
            onAdd={onAdd}
          />
        ))}
      </div>
    </section>
  );
}

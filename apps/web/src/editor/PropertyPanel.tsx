import { useEffect, useState } from 'react';
import type {
  MaterialProp,
  MaterialRecord,
  PageSchema,
} from '../types';
import {
  findMaterial,
  findNodeMaterialMeta,
} from './material-meta';
import { findNodePath } from './state/schema-ops';

interface PropertyPanelProps {
  schema: PageSchema;
  selectedId: string | null;
  materials: MaterialRecord[];
  onChange: (
    nodeId: string,
    propName: string,
    value: unknown,
    historyKey?: string,
  ) => void;
  onReset: (nodeId: string, propName: string, value: unknown) => void;
}

interface FieldProps {
  prop: MaterialProp;
  value: unknown;
  onChange: (value: unknown) => void;
  onReset: () => void;
}

function FieldShell({
  prop,
  onReset,
  children,
}: {
  prop: MaterialProp;
  onReset: () => void;
  children: React.ReactNode;
}) {
  return (
    <label className="prop-field">
      <span className="prop-label-row">
        <span className="prop-label">{prop.title ?? prop.name}</span>
        <button
          type="button"
          className="prop-reset"
          title="重置为默认值"
          onClick={(e) => {
            e.preventDefault();
            onReset();
          }}
        >
          重置
        </button>
      </span>
      {children}
      {prop.description && (
        <span className="prop-desc">{prop.description}</span>
      )}
    </label>
  );
}

function JsonField({
  value,
  onChange,
}: {
  value: unknown;
  onChange: (value: unknown) => void;
}) {
  const [text, setText] = useState(() => JSON.stringify(value ?? null, null, 2));
  const [invalid, setInvalid] = useState(false);

  useEffect(() => {
    setText(JSON.stringify(value ?? null, null, 2));
    setInvalid(false);
  }, [value]);

  return (
    <span className="prop-json">
      <textarea
        rows={3}
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          setInvalid(false);
        }}
        onBlur={() => {
          try {
            const parsed = JSON.parse(text);
            setInvalid(false);
            onChange(parsed);
          } catch {
            setInvalid(true);
          }
        }}
      />
      {invalid && <span className="prop-error">JSON 格式不正确</span>}
    </span>
  );
}

function PropField({ prop, value, onChange, onReset }: FieldProps) {
  const effective = value === undefined ? prop.default : value;

  if (prop.type === 'boolean') {
    return (
      <FieldShell prop={prop} onReset={onReset}>
        <input
          type="checkbox"
          className="prop-checkbox"
          checked={Boolean(effective)}
          onChange={(e) => onChange(e.target.checked)}
        />
      </FieldShell>
    );
  }

  if (prop.type === 'number') {
    return (
      <FieldShell prop={prop} onReset={onReset}>
        <input
          type="number"
          value={
            effective === undefined || effective === null
              ? ''
              : String(effective)
          }
          onChange={(e) => {
            const raw = e.target.value;
            if (raw === '') return onChange(undefined);
            const num = Number(raw);
            if (Number.isFinite(num)) onChange(num);
          }}
        />
      </FieldShell>
    );
  }

  if (prop.type === 'enum' || (prop.options && prop.options.length > 0)) {
    const options = prop.options ?? [];
    return (
      <FieldShell prop={prop} onReset={onReset}>
        <select
          value={effective === undefined ? '' : String(effective)}
          onChange={(e) => {
            const next = e.target.value;
            onChange(next === '' ? undefined : next);
          }}
        >
          <option value="">（未设置）</option>
          {options.map((opt) => (
            <option key={opt} value={opt}>
              {opt}
            </option>
          ))}
        </select>
      </FieldShell>
    );
  }

  if (prop.type === 'string') {
    return (
      <FieldShell prop={prop} onReset={onReset}>
        <input
          type="text"
          value={effective === undefined ? '' : String(effective)}
          onChange={(e) => onChange(e.target.value)}
        />
      </FieldShell>
    );
  }

  return (
    <FieldShell prop={prop} onReset={onReset}>
      <JsonField value={effective} onChange={onChange} />
    </FieldShell>
  );
}

export default function PropertyPanel({
  schema,
  selectedId,
  materials,
  onChange,
  onReset,
}: PropertyPanelProps) {
  const loc = selectedId ? findNodePath(schema, selectedId) : null;

  if (!loc) {
    return (
      <section className="panel-section property-section">
        <h3 className="panel-title">属性</h3>
        <p className="empty-hint">在画布或大纲树中选择一个节点</p>
      </section>
    );
  }

  const node = loc.node;
  const isRoot = loc.parent === null;
  const material = findMaterial(materials, node.componentName);
  const meta = findNodeMaterialMeta(schema, node.componentName, materials);

  return (
    <section className="panel-section property-section">
      <h3 className="panel-title">属性</h3>
      <div className="prop-node-info">
        <div className="prop-node-title">
          <strong>{material?.name ?? node.componentName}</strong>
          <span className="tag">{node.componentName}</span>
          {meta?.container && <span className="tag container">容器</span>}
        </div>
        <div className="prop-node-id">节点 id：{node.id}</div>
        {meta?.description && (
          <div className="prop-node-desc">{meta.description}</div>
        )}
      </div>

      {isRoot ? (
        <p className="panel-hint">
          Page 是页面根节点，不可删除 / 移动；从左侧组件面板添加子节点。
        </p>
      ) : !material ? (
        <p className="panel-hint">
          组件 {node.componentName} 未注册物料，无法编辑属性。
        </p>
      ) : !meta || !meta.props || meta.props.length === 0 ? (
        <p className="panel-hint">该物料没有可配置的属性</p>
      ) : (
        <div className="prop-fields">
          {meta.props.map((prop) => (
            <PropField
              key={`${node.id}:${prop.name}`}
              prop={prop}
              value={node.props?.[prop.name]}
              onChange={(value) =>
                onChange(
                  node.id,
                  prop.name,
                  value,
                  `${node.id}:${prop.name}`,
                )
              }
              onReset={() => onReset(node.id, prop.name, prop.default)}
            />
          ))}
        </div>
      )}
    </section>
  );
}

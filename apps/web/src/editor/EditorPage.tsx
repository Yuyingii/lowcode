import {
  useCallback,
  useEffect,
  useReducer,
  useRef,
  useState,
} from 'react';
import {
  DndContext,
  DragOverlay,
  PointerSensor,
  pointerWithin,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
} from '@dnd-kit/core';
import { api, ApiError } from '../api/client';
import type {
  MaterialRecord,
  PageSchema,
  PublishTaskRecord,
} from '../types';
import Canvas, { type DeviceMode } from './Canvas';
import ComponentPanel from './ComponentPanel';
import OutlineTree from './OutlineTree';
import PropertyPanel from './PropertyPanel';
import VersionDrawer from './VersionDrawer';
import {
  componentLabel,
  findMaterial,
  findMaterialMeta,
  isContainerComponent,
} from './material-meta';
import {
  createEditorState,
  editorReducer,
  isDirty,
} from './state/editor-reducer';
import {
  canContain,
  collectNodeIds,
  createNode,
  duplicateNode,
  ensureComponentMap,
  findNodePath,
  getRoot,
  insertNode,
  isInSubtree,
  moveNode,
  removeNode,
  setNodeProp,
} from './state/schema-ops';

interface EditorPageProps {
  pageId: string;
  onBack: () => void;
}

const EMPTY_SCHEMA: PageSchema = {
  version: '1.0.0',
  componentsMap: [],
  componentsTree: [],
};

type PublishPhase =
  | 'idle'
  | 'saving'
  | 'publishing'
  | 'polling'
  | 'published'
  | 'failed';

interface PublishUi {
  phase: PublishPhase;
  version?: number;
  message?: string;
  artifactUrl?: string;
}

function errorText(err: unknown): string {
  return err instanceof ApiError ? err.message : String(err);
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

function getDragPointer(event: DragEndEvent): { x: number; y: number } | null {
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

function findCanvasTargetAt(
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
function resolveDropTarget(
  schema: PageSchema,
  targetNodeId: string,
  ratio: number,
  isContainer: (componentName: string) => boolean,
): { parentId: string; index: number } | null {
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

export default function EditorPage({ pageId, onBack }: EditorPageProps) {
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [pageName, setPageName] = useState('');
  const [publishedVersion, setPublishedVersion] = useState<number | null>(null);
  const [materials, setMaterials] = useState<MaterialRecord[]>([]);
  const [state, dispatch] = useReducer(
    editorReducer,
    EMPTY_SCHEMA,
    createEditorState,
  );
  const [device, setDevice] = useState<DeviceMode>('full');
  const [activeDragLabel, setActiveDragLabel] = useState<string | null>(null);
  const [versionOpen, setVersionOpen] = useState(false);
  const [versionTick, setVersionTick] = useState(0);
  const [publishUi, setPublishUi] = useState<PublishUi>({ phase: 'idle' });

  const latestRef = useRef(state);
  latestRef.current = state;
  const materialsRef = useRef(materials);
  materialsRef.current = materials;
  const pageIdRef = useRef(pageId);
  pageIdRef.current = pageId;
  const savedSchemaRef = useRef<PageSchema>(EMPTY_SCHEMA);
  const savePromiseRef = useRef<Promise<boolean> | null>(null);
  const publishBusyRef = useRef(false);
  const mountedRef = useRef(true);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
  );

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  // 加载页面 + 物料
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setLoadError(null);
    Promise.all([api.getPage(pageId), api.listMaterials()])
      .then(([page, mats]) => {
        if (cancelled) return;
        savedSchemaRef.current = page.schemaJson;
        setPageName(page.name);
        setPublishedVersion(page.publishedVersion ?? null);
        setMaterials(mats);
        dispatch({ type: 'LOAD', schema: page.schemaJson });
        setLoading(false);
      })
      .catch((err) => {
        if (cancelled) return;
        setLoadError(errorText(err));
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [pageId]);

  const refreshPageMeta = useCallback(async () => {
    try {
      const page = await api.getPage(pageIdRef.current);
      if (!mountedRef.current) return;
      setPageName(page.name);
      setPublishedVersion(page.publishedVersion ?? null);
    } catch {
      // ignore meta refresh errors
    }
  }, []);

  /** 保存最新草稿；若保存期间又有新编辑会继续保存，直到不脏或失败 */
  const saveNow = useCallback(async (keepalive = false): Promise<boolean> => {
    for (let attempt = 0; attempt < 5; attempt++) {
      const inFlight = savePromiseRef.current;
      if (inFlight) {
        const ok = await inFlight;
        if (!ok) return false;
        if (latestRef.current.schema === savedSchemaRef.current) return true;
        continue;
      }
      const current = latestRef.current;
      if (current.schema === savedSchemaRef.current) return true;
      const schemaToSave = current.schema;
      dispatch({ type: 'SAVE_START' });
      const request = api
        .updatePage(pageIdRef.current, schemaToSave, keepalive)
        .then(() => {
          savedSchemaRef.current = schemaToSave;
          dispatch({ type: 'SAVE_SUCCESS', savedSchema: schemaToSave });
          return true;
        })
        .catch((err) => {
          dispatch({ type: 'SAVE_ERROR', message: errorText(err) });
          return false;
        });
      savePromiseRef.current = request.finally(() => {
        savePromiseRef.current = null;
      });
      const ok = await savePromiseRef.current;
      if (!ok) return false;
      if (latestRef.current.schema === savedSchemaRef.current) return true;
    }
    return latestRef.current.schema === savedSchemaRef.current;
  }, []);

  // 自动保存：1s 防抖，失败后 3s 重试
  useEffect(() => {
    if (loading || loadError) return;
    if (state.schema === state.savedSchema) return;
    const delay = state.saveError ? 3000 : 1000;
    const timer = window.setTimeout(() => {
      void saveNow();
    }, delay);
    return () => window.clearTimeout(timer);
  }, [state.schema, state.savedSchema, state.saveError, loading, loadError, saveNow]);

  // 离页兜底：beforeunload / 切后台 / 组件卸载
  useEffect(() => {
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (latestRef.current.schema !== savedSchemaRef.current) {
        void saveNow(true);
        e.preventDefault();
        e.returnValue = '';
      }
    };
    const onVisibility = () => {
      if (
        document.visibilityState === 'hidden' &&
        latestRef.current.schema !== savedSchemaRef.current
      ) {
        void saveNow(true);
      }
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('beforeunload', onBeforeUnload);
      document.removeEventListener('visibilitychange', onVisibility);
      if (latestRef.current.schema !== savedSchemaRef.current) {
        void api
          .updatePage(pageIdRef.current, latestRef.current.schema, true)
          .catch(() => undefined);
      }
    };
  }, [saveNow]);

  const apply = useCallback(
    (
      next: PageSchema,
      opts?: { selectedId?: string | null; historyKey?: string },
    ) => {
      if (next === latestRef.current.schema) return;
      dispatch({
        type: 'APPLY',
        schema: next,
        selectedId: opts?.selectedId,
        historyKey: opts?.historyKey,
      });
    },
    [],
  );

  const handleSelect = useCallback((id: string | null) => {
    dispatch({ type: 'SELECT', id });
  }, []);

  const handleHover = useCallback((id: string | null) => {
    dispatch({ type: 'HOVER', id });
  }, []);

  const addComponentAt = useCallback(
    (componentName: string, parentIdOverride?: string, index?: number) => {
      const current = latestRef.current;
      const schema = current.schema;
      const mats = materialsRef.current;
      const material = findMaterial(mats, componentName);
      if (!material) {
        dispatch({ type: 'SET_ERROR', message: `物料 ${componentName} 未注册` });
        return;
      }
      const mappedVersion = schema.componentsMap?.find(
        (item) => item.componentName === componentName,
      )?.version;
      const targetVersion = mappedVersion ?? material.latestVersion;
      const meta = findMaterialMeta(mats, componentName, targetVersion);
      const isContainer = (name: string) => isContainerComponent(mats, name);

      let parentId = parentIdOverride;
      if (!parentId) {
        const root = getRoot(schema);
        parentId = root?.id;
        const selectedLoc = current.selectedId
          ? findNodePath(schema, current.selectedId)
          : null;
        if (selectedLoc) {
          if (canContain(selectedLoc.node, isContainer)) {
            parentId = selectedLoc.node.id;
          } else if (selectedLoc.parent) {
            parentId = selectedLoc.parent.id;
          }
        }
      }
      if (!parentId) return;
      const parentLoc = findNodePath(schema, parentId);
      if (!parentLoc) return;
      if (!canContain(parentLoc.node, isContainer)) {
        dispatch({
          type: 'SET_ERROR',
          message: `${parentLoc.node.componentName} 不是容器，不能添加子节点`,
        });
        return;
      }

      const node = createNode(componentName, meta?.props, collectNodeIds(schema));
      let next = ensureComponentMap(schema, componentName, targetVersion);
      next = insertNode(next, parentId, node, index);
      apply(next, { selectedId: node.id });
    },
    [apply],
  );

  const handleAddComponent = useCallback(
    (componentName: string) => addComponentAt(componentName),
    [addComponentAt],
  );

  const handleDelete = useCallback(
    (id: string) => {
      const schema = latestRef.current.schema;
      const loc = findNodePath(schema, id);
      if (!loc || !loc.parent) return;
      apply(removeNode(schema, id), { selectedId: loc.parent.id });
    },
    [apply],
  );

  const handleDuplicate = useCallback(
    (id: string) => {
      const result = duplicateNode(latestRef.current.schema, id);
      if (!result) return;
      apply(result.schema, { selectedId: result.newId });
    },
    [apply],
  );

  const handleMove = useCallback(
    (id: string, direction: -1 | 1) => {
      const schema = latestRef.current.schema;
      const loc = findNodePath(schema, id);
      if (!loc || !loc.parent) return;
      const siblings = loc.parent.children ?? [];
      if (direction === -1 && loc.index === 0) return;
      if (direction === 1 && loc.index >= siblings.length - 1) return;
      const targetIndex = direction === 1 ? loc.index + 2 : loc.index - 1;
      const next = moveNode(schema, id, loc.parent.id, targetIndex);
      if (next !== schema) apply(next, { selectedId: id });
    },
    [apply],
  );

  const handlePropChange = useCallback(
    (
      nodeId: string,
      propName: string,
      value: unknown,
      historyKey?: string,
    ) => {
      const next = setNodeProp(
        latestRef.current.schema,
        nodeId,
        propName,
        value,
      );
      apply(next, { historyKey });
    },
    [apply],
  );

  const handlePropReset = useCallback(
    (nodeId: string, propName: string, defaultValue: unknown) => {
      const next = setNodeProp(
        latestRef.current.schema,
        nodeId,
        propName,
        defaultValue,
      );
      apply(next);
    },
    [apply],
  );

  const handleDragStart = useCallback((event: DragStartEvent) => {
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
  }, []);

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
      const draggedNodeId = data.kind === 'node' ? (data.nodeId as string) : null;

      function resolveFromOver(): { parentId: string; index: number } | null {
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
    [addComponentAt, apply],
  );

  const handleBack = useCallback(async () => {
    const ok = await saveNow();
    if (ok) onBack();
  }, [saveNow, onBack]);

  const handlePublish = useCallback(async () => {
    if (publishBusyRef.current) return;
    publishBusyRef.current = true;
    try {
      setPublishUi({ phase: 'saving' });
      const ok = await saveNow();
      if (!ok) {
        setPublishUi({ phase: 'failed', message: '自动保存失败，无法发布' });
        return;
      }
      setPublishUi({ phase: 'publishing' });
      let current: PublishTaskRecord = await api.startPublish(
        pageIdRef.current,
      );
      setPublishUi({
        phase: 'polling',
        version: current.version,
        message: `v${current.version} ${current.status}`,
      });
      for (
        let i = 0;
        i < 120 &&
        current.status !== 'published' &&
        current.status !== 'failed';
        i++
      ) {
        await sleep(500);
        if (!mountedRef.current) return;
        current = await api.getPublishTask(current.id);
        setPublishUi({
          phase: 'polling',
          version: current.version,
          message: `v${current.version} ${current.status}`,
        });
      }
      if (current.status === 'published') {
        setPublishUi({
          phase: 'published',
          version: current.version,
          message: `v${current.version} 发布成功`,
          artifactUrl: current.artifactUrl ?? undefined,
        });
        setVersionTick((v) => v + 1);
        void refreshPageMeta();
      } else if (current.status === 'failed') {
        setPublishUi({
          phase: 'failed',
          message: current.error ?? '发布失败',
        });
      } else {
        setPublishUi({
          phase: 'failed',
          message: `发布超时（当前状态 ${current.status}），请稍后在版本历史查看`,
        });
      }
    } catch (err) {
      setPublishUi({ phase: 'failed', message: errorText(err) });
    } finally {
      publishBusyRef.current = false;
    }
  }, [refreshPageMeta, saveNow]);

  // 键盘快捷键
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const editable =
        !!target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);
      const mod = e.metaKey || e.ctrlKey;
      if (mod && e.key.toLowerCase() === 's') {
        e.preventDefault();
        void saveNow();
        return;
      }
      if (editable) return;
      if (mod && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        dispatch({ type: e.shiftKey ? 'REDO' : 'UNDO' });
        return;
      }
      if (mod && e.key.toLowerCase() === 'd') {
        e.preventDefault();
        const id = latestRef.current.selectedId;
        if (id) handleDuplicate(id);
        return;
      }
      if (e.key === 'Escape') {
        dispatch({ type: 'SELECT', id: null });
        return;
      }
      if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        const id = latestRef.current.selectedId;
        if (id) handleDelete(id);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleDelete, handleDuplicate, saveNow]);

  if (loading) {
    return <div className="editor-loading">加载中…</div>;
  }

  if (loadError) {
    return (
      <div className="editor-loading">
        <p className="error-banner">加载失败：{loadError}</p>
        <button type="button" onClick={onBack}>
          返回列表
        </button>
      </div>
    );
  }

  const dirty = isDirty(state);
  let saveText = '已保存';
  let saveClass = 'saved';
  if (state.saveError) {
    saveText = `保存失败：${state.saveError}`;
    saveClass = 'error';
  } else if (state.saving) {
    saveText = '保存中…';
    saveClass = 'saving';
  } else if (dirty) {
    saveText = '未保存';
    saveClass = 'dirty';
  }

  const publishing =
    publishUi.phase === 'saving' ||
    publishUi.phase === 'publishing' ||
    publishUi.phase === 'polling';

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={pointerWithin}
      onDragStart={handleDragStart}
      onDragEnd={handleDragEnd}
      onDragCancel={() => setActiveDragLabel(null)}
    >
      <div className="editor">
        <header className="editor-topbar">
          <div className="topbar-left">
            <button
              type="button"
              className="icon-btn"
              title="返回列表"
              onClick={() => void handleBack()}
            >
              ←
            </button>
            <strong className="page-name">{pageName || '未命名页面'}</strong>
            {publishedVersion ? (
              <span className="badge published">
                已发布 v{publishedVersion}
              </span>
            ) : (
              <span className="badge draft">未发布</span>
            )}
            {dirty && <span className="dirty-dot" title="有未保存改动" />}
          </div>

          <div className="topbar-center">
            <button
              type="button"
              className="icon-btn"
              title="撤销 (Cmd/Ctrl+Z)"
              disabled={state.past.length === 0}
              onClick={() => dispatch({ type: 'UNDO' })}
            >
              ↶
            </button>
            <button
              type="button"
              className="icon-btn"
              title="重做 (Shift+Cmd/Ctrl+Z)"
              disabled={state.future.length === 0}
              onClick={() => dispatch({ type: 'REDO' })}
            >
              ↷
            </button>
            <div className="device-switch">
              {(
                [
                  ['full', '桌面'],
                  ['tablet', '平板'],
                  ['mobile', '手机'],
                ] as const
              ).map(([mode, label]) => (
                <button
                  key={mode}
                  type="button"
                  className={device === mode ? 'active' : ''}
                  onClick={() => setDevice(mode)}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="topbar-right">
            <span className={`save-status ${saveClass}`}>{saveText}</span>
            <button
              type="button"
              className="secondary-btn"
              onClick={() => void saveNow()}
            >
              保存
            </button>
            <button
              type="button"
              className="secondary-btn"
              onClick={() => setVersionOpen(true)}
            >
              版本历史
            </button>
            <button
              type="button"
              className="btn-primary"
              disabled={publishing}
              onClick={() => void handlePublish()}
            >
              {publishing ? '发布中…' : '发布'}
            </button>
          </div>
        </header>

        {state.error && (
          <div className="error-banner banner-row">
            <span>{state.error}</span>
            <button
              type="button"
              className="icon-btn"
              onClick={() => dispatch({ type: 'SET_ERROR', message: null })}
            >
              ✕
            </button>
          </div>
        )}

        {publishUi.phase !== 'idle' && (
          <div className={`publish-banner phase-${publishUi.phase}`}>
            {publishUi.phase === 'saving' && <span>保存草稿中…</span>}
            {publishUi.phase === 'publishing' && <span>提交发布任务…</span>}
            {publishUi.phase === 'polling' && (
              <span>发布中：{publishUi.message}</span>
            )}
            {publishUi.phase === 'published' && (
              <>
                <span>🎉 {publishUi.message}</span>
                {publishUi.artifactUrl && (
                  <a
                    href={publishUi.artifactUrl}
                    target="_blank"
                    rel="noreferrer"
                  >
                    打开产物
                  </a>
                )}
                <button
                  type="button"
                  className="icon-btn"
                  onClick={() => setPublishUi({ phase: 'idle' })}
                >
                  ✕
                </button>
              </>
            )}
            {publishUi.phase === 'failed' && (
              <>
                <span>发布失败：{publishUi.message}</span>
                <button
                  type="button"
                  className="icon-btn"
                  onClick={() => setPublishUi({ phase: 'idle' })}
                >
                  ✕
                </button>
              </>
            )}
          </div>
        )}

        <div className="editor-body">
          <aside className="editor-left">
            <ComponentPanel
              materials={materials}
              onAdd={handleAddComponent}
            />
            <OutlineTree
              schema={state.schema}
              selectedId={state.selectedId}
              hoveredId={state.hoveredId}
              materials={materials}
              onSelect={handleSelect}
              onHover={handleHover}
              onDelete={handleDelete}
              onDuplicate={handleDuplicate}
              onMove={handleMove}
            />
          </aside>

          <main className="editor-center">
            <Canvas
              schema={state.schema}
              selectedId={state.selectedId}
              hoveredId={state.hoveredId}
              materials={materials}
              device={device}
              onSelect={handleSelect}
              onHover={handleHover}
            />
          </main>

          <aside className="editor-right">
            <PropertyPanel
              schema={state.schema}
              selectedId={state.selectedId}
              materials={materials}
              onChange={handlePropChange}
              onReset={handlePropReset}
            />
          </aside>
        </div>

        <VersionDrawer
          pageId={pageId}
          open={versionOpen}
          refreshKey={versionTick}
          onClose={() => setVersionOpen(false)}
          onChanged={() => {
            setVersionTick((v) => v + 1);
            void refreshPageMeta();
          }}
        />

        <DragOverlay>
          {activeDragLabel ? (
            <div className="drag-preview">{activeDragLabel}</div>
          ) : null}
        </DragOverlay>
      </div>
    </DndContext>
  );
}

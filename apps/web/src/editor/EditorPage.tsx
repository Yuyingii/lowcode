import { useCallback, useReducer, useRef, useState } from 'react';
import {
  DndContext,
  DragOverlay,
  pointerWithin,
} from '@dnd-kit/core';
import type { MaterialRecord, PageSchema } from '../types';
import AiGenerateModal from './AiGenerateModal';
import Canvas, { type DeviceMode } from './Canvas';
import ComponentPanel from './ComponentPanel';
import EditorTopbar from './EditorTopbar';
import OutlineTree from './OutlineTree';
import PropertyPanel from './PropertyPanel';
import StatusBanners from './StatusBanners';
import VersionDrawer from './VersionDrawer';
import { useAutosave } from './useAutosave';
import { useEditorData } from './useEditorData';
import { useEditorDnd } from './useEditorDnd';
import { useEditorShortcuts } from './useEditorShortcuts';
import { usePublish } from './usePublish';
import { useSchemaActions } from './useSchemaActions';
import {
  createEditorState,
  editorReducer,
  isDirty,
} from './state/editor-reducer';

interface EditorPageProps {
  pageId: string;
  onBack: () => void;
}

const EMPTY_SCHEMA: PageSchema = {
  version: '1.0.0',
  componentsMap: [],
  componentsTree: [],
};

export default function EditorPage({ pageId, onBack }: EditorPageProps) {
  const [state, dispatch] = useReducer(
    editorReducer,
    EMPTY_SCHEMA,
    createEditorState,
  );
  const [device, setDevice] = useState<DeviceMode>('full');
  const [versionOpen, setVersionOpen] = useState(false);
  const [versionTick, setVersionTick] = useState(0);
  const [aiOpen, setAiOpen] = useState(false);

  const latestRef = useRef(state);
  latestRef.current = state;
  const materialsRef = useRef<MaterialRecord[]>([]);

  const { saveNow, markSaved } = useAutosave({ pageId, state, dispatch });
  const {
    loading,
    loadError,
    pageName,
    publishedVersion,
    materials,
    refreshPageMeta,
  } = useEditorData({ pageId, dispatch, markSaved });
  materialsRef.current = materials;

  const actions = useSchemaActions({ latestRef, materialsRef, dispatch });
  const dnd = useEditorDnd({
    latestRef,
    materialsRef,
    addComponentAt: actions.addComponentAt,
    apply: actions.apply,
  });
  const bumpVersions = useCallback(
    () => setVersionTick((v) => v + 1),
    [],
  );
  const publish = usePublish({
    pageId,
    saveNow,
    refreshPageMeta,
    onVersionChange: bumpVersions,
  });

  const handleBack = useCallback(async () => {
    const ok = await saveNow();
    if (ok) onBack();
  }, [onBack, saveNow]);

  useEditorShortcuts({
    latestRef,
    dispatch,
    saveNow,
    onDelete: actions.handleDelete,
    onDuplicate: actions.handleDuplicate,
  });

  const handleAiApply = useCallback(
    (schema: PageSchema) => {
      actions.apply(schema, {});
      setAiOpen(false);
    },
    [actions],
  );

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

  return (
    <DndContext
      sensors={dnd.sensors}
      collisionDetection={pointerWithin}
      onDragStart={dnd.handleDragStart}
      onDragEnd={dnd.handleDragEnd}
      onDragCancel={dnd.cancelDrag}
    >
      <div className="editor">
        <EditorTopbar
          pageName={pageName}
          publishedVersion={publishedVersion}
          dirty={dirty}
          canUndo={state.past.length > 0}
          canRedo={state.future.length > 0}
          device={device}
          saveText={saveText}
          saveClass={saveClass}
          publishing={publish.publishing}
          onBack={() => void handleBack()}
          onUndo={() => dispatch({ type: 'UNDO' })}
          onRedo={() => dispatch({ type: 'REDO' })}
          onDeviceChange={setDevice}
          onSave={() => void saveNow()}
          onOpenAi={() => setAiOpen(true)}
          onOpenVersions={() => setVersionOpen(true)}
          onPublish={() => void publish.handlePublish()}
        />

        <StatusBanners
          error={state.error}
          publishUi={publish.publishUi}
          onDismissError={() => dispatch({ type: 'SET_ERROR', message: null })}
          onDismissPublish={publish.resetPublish}
        />

        <div className="editor-body">
          <aside className="editor-left">
            <ComponentPanel
              materials={materials}
              onAdd={actions.handleAddComponent}
            />
            <OutlineTree
              schema={state.schema}
              selectedId={state.selectedId}
              hoveredId={state.hoveredId}
              materials={materials}
              onSelect={actions.handleSelect}
              onHover={actions.handleHover}
              onDelete={actions.handleDelete}
              onDuplicate={actions.handleDuplicate}
              onMove={actions.handleMove}
            />
          </aside>

          <main className="editor-center">
            <Canvas
              schema={state.schema}
              selectedId={state.selectedId}
              hoveredId={state.hoveredId}
              materials={materials}
              device={device}
              onSelect={actions.handleSelect}
              onHover={actions.handleHover}
            />
          </main>

          <aside className="editor-right">
            <PropertyPanel
              schema={state.schema}
              selectedId={state.selectedId}
              materials={materials}
              onChange={actions.handlePropChange}
              onReset={actions.handlePropReset}
            />
          </aside>
        </div>

        <VersionDrawer
          pageId={pageId}
          open={versionOpen}
          refreshKey={versionTick}
          onClose={() => setVersionOpen(false)}
          onChanged={() => {
            bumpVersions();
            void refreshPageMeta();
          }}
        />

        {aiOpen && (
          <AiGenerateModal
            onClose={() => setAiOpen(false)}
            onApply={handleAiApply}
          />
        )}

        <DragOverlay>
          {dnd.activeDragLabel ? (
            <div className="drag-preview">{dnd.activeDragLabel}</div>
          ) : null}
        </DragOverlay>
      </div>
    </DndContext>
  );
}

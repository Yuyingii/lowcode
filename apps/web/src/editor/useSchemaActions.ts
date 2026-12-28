import { useCallback, type Dispatch } from 'react';
import type { MaterialRecord, PageSchema } from '../types';
import {
  findMaterial,
  findMaterialMeta,
  isContainerComponent,
} from './material-meta';
import type { EditorAction, EditorState } from './state/editor-reducer';
import {
  canContain,
  collectNodeIds,
  createNode,
  duplicateNode,
  ensureComponentMap,
  findNodePath,
  getRoot,
  insertNode,
  moveNode,
  removeNode,
  setNodeProp,
} from './state/schema-ops';

interface UseSchemaActionsArgs {
  latestRef: { current: EditorState };
  materialsRef: { current: MaterialRecord[] };
  dispatch: Dispatch<EditorAction>;
}

export function useSchemaActions({
  latestRef,
  materialsRef,
  dispatch,
}: UseSchemaActionsArgs) {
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
    [dispatch, latestRef],
  );

  const handleSelect = useCallback(
    (id: string | null) => {
      dispatch({ type: 'SELECT', id });
    },
    [dispatch],
  );

  const handleHover = useCallback(
    (id: string | null) => {
      dispatch({ type: 'HOVER', id });
    },
    [dispatch],
  );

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
    [apply, dispatch, latestRef, materialsRef],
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
    [apply, latestRef],
  );

  const handleDuplicate = useCallback(
    (id: string) => {
      const result = duplicateNode(latestRef.current.schema, id);
      if (!result) return;
      apply(result.schema, { selectedId: result.newId });
    },
    [apply, latestRef],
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
    [apply, latestRef],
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
    [apply, latestRef],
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
    [apply, latestRef],
  );

  return {
    apply,
    addComponentAt,
    handleSelect,
    handleHover,
    handleAddComponent,
    handleDelete,
    handleDuplicate,
    handleMove,
    handlePropChange,
    handlePropReset,
  };
}

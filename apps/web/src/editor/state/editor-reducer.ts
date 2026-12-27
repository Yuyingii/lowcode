import type { PageSchema } from '../../types';
import { findNodePath } from './schema-ops';

export interface EditorState {
  /** 当前草稿（唯一数据源） */
  schema: PageSchema;
  /** 最近一次保存成功的 schema 引用（用于 dirty 判定） */
  savedSchema: PageSchema;
  selectedId: string | null;
  hoveredId: string | null;
  past: PageSchema[];
  future: PageSchema[];
  lastHistoryKey: string | null;
  lastHistoryAt: number;
  saving: boolean;
  saveError: string | null;
  error: string | null;
}

export type EditorAction =
  | { type: 'LOAD'; schema: PageSchema; selectedId?: string | null }
  | { type: 'SELECT'; id: string | null }
  | { type: 'HOVER'; id: string | null }
  | {
      type: 'APPLY';
      schema: PageSchema;
      selectedId?: string | null;
      historyKey?: string;
      now?: number;
    }
  | { type: 'UNDO' }
  | { type: 'REDO' }
  | { type: 'SAVE_START' }
  | { type: 'SAVE_SUCCESS'; savedSchema: PageSchema }
  | { type: 'SAVE_ERROR'; message: string }
  | { type: 'SET_ERROR'; message: string | null };

const HISTORY_LIMIT = 100;
const COALESCE_MS = 800;

function ensureSelection(schema: PageSchema, id: string | null): string | null {
  if (id && findNodePath(schema, id)) return id;
  return schema.componentsTree?.[0]?.id ?? null;
}

export function createEditorState(schema: PageSchema): EditorState {
  return {
    schema,
    savedSchema: schema,
    selectedId: schema.componentsTree?.[0]?.id ?? null,
    hoveredId: null,
    past: [],
    future: [],
    lastHistoryKey: null,
    lastHistoryAt: 0,
    saving: false,
    saveError: null,
    error: null,
  };
}

export function editorReducer(
  state: EditorState,
  action: EditorAction,
): EditorState {
  switch (action.type) {
    case 'LOAD':
      return createEditorState(action.schema);

    case 'SELECT':
      return { ...state, selectedId: action.id };

    case 'HOVER':
      if (state.hoveredId === action.id) return state;
      return { ...state, hoveredId: action.id };

    case 'APPLY': {
      if (action.schema === state.schema) return state;
      const now = action.now ?? Date.now();
      const coalesce =
        !!action.historyKey &&
        state.lastHistoryKey === action.historyKey &&
        now - state.lastHistoryAt <= COALESCE_MS;

      let past = state.past;
      if (!coalesce) {
        past = [...state.past, state.schema];
        if (past.length > HISTORY_LIMIT) {
          past = past.slice(past.length - HISTORY_LIMIT);
        }
      }

      const selectedId =
        action.selectedId !== undefined
          ? ensureSelection(action.schema, action.selectedId)
          : ensureSelection(action.schema, state.selectedId);
      const hoveredId =
        state.hoveredId && findNodePath(action.schema, state.hoveredId)
          ? state.hoveredId
          : null;

      return {
        ...state,
        schema: action.schema,
        selectedId,
        hoveredId,
        past,
        future: [],
        lastHistoryKey: action.historyKey ?? null,
        lastHistoryAt: action.historyKey ? now : 0,
      };
    }

    case 'UNDO': {
      if (state.past.length === 0) return state;
      const previous = state.past[state.past.length - 1];
      return {
        ...state,
        schema: previous,
        selectedId: ensureSelection(previous, state.selectedId),
        hoveredId: null,
        past: state.past.slice(0, -1),
        future: [state.schema, ...state.future],
        lastHistoryKey: null,
        lastHistoryAt: 0,
      };
    }

    case 'REDO': {
      if (state.future.length === 0) return state;
      const next = state.future[0];
      return {
        ...state,
        schema: next,
        selectedId: ensureSelection(next, state.selectedId),
        hoveredId: null,
        past: [...state.past, state.schema],
        future: state.future.slice(1),
        lastHistoryKey: null,
        lastHistoryAt: 0,
      };
    }

    case 'SAVE_START':
      return { ...state, saving: true, saveError: null };

    case 'SAVE_SUCCESS':
      return {
        ...state,
        saving: false,
        savedSchema: action.savedSchema,
        saveError: null,
      };

    case 'SAVE_ERROR':
      return { ...state, saving: false, saveError: action.message };

    case 'SET_ERROR':
      return { ...state, error: action.message };

    default:
      return state;
  }
}

/** schema 是否相对最近保存有改动（引用对比即可） */
export function isDirty(state: EditorState): boolean {
  return state.schema !== state.savedSchema;
}

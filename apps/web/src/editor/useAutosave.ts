import { useCallback, useEffect, useRef, type Dispatch } from 'react';
import { api, errorText } from '../api/client';
import type { PageSchema } from '../types';
import type { EditorAction, EditorState } from './state/editor-reducer';

interface UseAutosaveArgs {
  pageId: string;
  state: EditorState;
  dispatch: Dispatch<EditorAction>;
}

export function useAutosave({ pageId, state, dispatch }: UseAutosaveArgs) {
  const latestRef = useRef(state);
  latestRef.current = state;
  const pageIdRef = useRef(pageId);
  pageIdRef.current = pageId;
  const savedSchemaRef = useRef<PageSchema>(state.schema);
  const savePromiseRef = useRef<Promise<boolean> | null>(null);

  /** 页面加载完成后，把初始 schema 记为已保存 */
  const markSaved = useCallback((schema: PageSchema) => {
    savedSchemaRef.current = schema;
  }, []);

  /** 保存最新草稿；若保存期间又有新编辑会继续保存，直到不脏或失败 */
  const saveNow = useCallback(
    async (keepalive = false): Promise<boolean> => {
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
    },
    [dispatch],
  );

  // 自动保存：1s 防抖，失败后 3s 重试
  useEffect(() => {
    if (state.schema === state.savedSchema) return;
    const delay = state.saveError ? 3000 : 1000;
    const timer = window.setTimeout(() => {
      void saveNow();
    }, delay);
    return () => window.clearTimeout(timer);
  }, [state.schema, state.savedSchema, state.saveError, saveNow]);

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

  return { saveNow, markSaved };
}

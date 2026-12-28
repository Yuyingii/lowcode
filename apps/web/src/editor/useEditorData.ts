import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type Dispatch,
} from 'react';
import { api, errorText } from '../api/client';
import type { MaterialRecord, PageSchema } from '../types';
import type { EditorAction } from './state/editor-reducer';

interface UseEditorDataArgs {
  pageId: string;
  dispatch: Dispatch<EditorAction>;
  markSaved: (schema: PageSchema) => void;
}

export function useEditorData({
  pageId,
  dispatch,
  markSaved,
}: UseEditorDataArgs) {
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [pageName, setPageName] = useState('');
  const [publishedVersion, setPublishedVersion] = useState<number | null>(null);
  const [materials, setMaterials] = useState<MaterialRecord[]>([]);
  const mountedRef = useRef(true);
  const pageIdRef = useRef(pageId);
  pageIdRef.current = pageId;

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setLoadError(null);
    Promise.all([api.getPage(pageId), api.listMaterials()])
      .then(([page, mats]) => {
        if (cancelled) return;
        markSaved(page.schemaJson);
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
  }, [pageId, dispatch, markSaved]);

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

  return {
    loading,
    loadError,
    pageName,
    publishedVersion,
    materials,
    refreshPageMeta,
  };
}

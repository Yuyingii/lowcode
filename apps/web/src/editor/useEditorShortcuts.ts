import { useEffect, type Dispatch } from 'react';
import type { EditorAction, EditorState } from './state/editor-reducer';

interface UseEditorShortcutsArgs {
  latestRef: { current: EditorState };
  dispatch: Dispatch<EditorAction>;
  saveNow: (keepalive?: boolean) => Promise<boolean>;
  onDelete: (id: string) => void;
  onDuplicate: (id: string) => void;
}

export function useEditorShortcuts({
  latestRef,
  dispatch,
  saveNow,
  onDelete,
  onDuplicate,
}: UseEditorShortcutsArgs) {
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
        if (id) onDuplicate(id);
        return;
      }
      if (e.key === 'Escape') {
        dispatch({ type: 'SELECT', id: null });
        return;
      }
      if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        const id = latestRef.current.selectedId;
        if (id) onDelete(id);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [dispatch, latestRef, onDelete, onDuplicate, saveNow]);
}

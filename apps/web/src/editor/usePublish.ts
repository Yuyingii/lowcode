import { useCallback, useEffect, useRef, useState } from 'react';
import { api, errorText } from '../api/client';
import type { PublishTaskRecord } from '../types';
import type { PublishUi } from './editor-types';

interface UsePublishArgs {
  pageId: string;
  saveNow: () => Promise<boolean>;
  refreshPageMeta: () => Promise<void>;
  onVersionChange: () => void;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

export function usePublish({
  pageId,
  saveNow,
  refreshPageMeta,
  onVersionChange,
}: UsePublishArgs) {
  const [publishUi, setPublishUi] = useState<PublishUi>({ phase: 'idle' });
  const busyRef = useRef(false);
  const aliveRef = useRef(true);
  const pageIdRef = useRef(pageId);
  pageIdRef.current = pageId;

  useEffect(() => {
    aliveRef.current = true;
    return () => {
      aliveRef.current = false;
    };
  }, []);

  const handlePublish = useCallback(async () => {
    if (busyRef.current) return;
    busyRef.current = true;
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
        if (!aliveRef.current) return;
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
        onVersionChange();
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
      busyRef.current = false;
    }
  }, [onVersionChange, refreshPageMeta, saveNow]);

  const resetPublish = useCallback(() => {
    setPublishUi({ phase: 'idle' });
  }, []);

  const publishing =
    publishUi.phase === 'saving' ||
    publishUi.phase === 'publishing' ||
    publishUi.phase === 'polling';

  return { publishUi, publishing, handlePublish, resetPublish };
}

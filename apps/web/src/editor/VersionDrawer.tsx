import { useEffect, useState } from 'react';
import { api, ApiError } from '../api/client';
import type { PublishTaskRecord } from '../types';

interface VersionDrawerProps {
  pageId: string;
  open: boolean;
  refreshKey: number;
  onClose: () => void;
  onChanged: () => void;
}

function errorText(err: unknown): string {
  return err instanceof ApiError ? err.message : String(err);
}

function formatTime(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString('zh-CN', { hour12: false });
}

export default function VersionDrawer({
  pageId,
  open,
  refreshKey,
  onClose,
  onChanged,
}: VersionDrawerProps) {
  const [tasks, setTasks] = useState<PublishTaskRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [busyVersion, setBusyVersion] = useState<number | null>(null);

  async function load() {
    setLoading(true);
    setError(null);
    try {
      setTasks(await api.listPublishTasks(pageId));
    } catch (err) {
      setError(errorText(err));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (!open) return;
    setMessage(null);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, pageId, refreshKey]);

  async function handleRollback(version: number) {
    if (busyVersion !== null) return;
    setBusyVersion(version);
    setMessage(null);
    setError(null);
    try {
      const res = await api.rollback(pageId, version);
      setMessage(`已回滚到 v${res.version}`);
      onChanged();
      await load();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusyVersion(null);
    }
  }

  if (!open) return null;

  return (
    <div className="version-drawer" role="dialog" aria-label="发布记录">
      <div className="version-drawer-head">
        <strong>发布记录</strong>
        <button type="button" className="icon-btn" onClick={onClose}>
          ✕
        </button>
      </div>
      <div className="version-drawer-body">
        {message && <p className="success-banner">{message}</p>}
        {error && <p className="error-banner">{error}</p>}
        {loading && <p className="empty-hint">加载中…</p>}
        {!loading && tasks.length === 0 && (
          <p className="empty-hint">还没有发布记录</p>
        )}
        {tasks.map((task) => (
          <div key={task.id} className="version-item">
            <div className="version-item-head">
              <strong>v{task.version}</strong>
              <span className={`status-badge status-${task.status}`}>
                {task.status}
              </span>
            </div>
            <div className="version-item-meta">
              <span>{formatTime(task.createdAt)}</span>
              {task.recoveryCount > 0 && (
                <span>恢复 {task.recoveryCount} 次</span>
              )}
            </div>
            {task.error && <p className="version-error">{task.error}</p>}
            <div className="version-item-actions">
              {task.artifactUrl && (
                <a
                  href={task.artifactUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="link-btn"
                >
                  查看产物
                </a>
              )}
              {task.status === 'published' && (
                <button
                  type="button"
                  className="secondary-btn"
                  disabled={busyVersion !== null}
                  onClick={() => void handleRollback(task.version)}
                >
                  {busyVersion === task.version
                    ? '回滚中…'
                    : `回滚到 v${task.version}`}
                </button>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

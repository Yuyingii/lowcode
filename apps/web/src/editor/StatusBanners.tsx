import type { PublishUi } from './editor-types';

interface StatusBannersProps {
  error: string | null;
  publishUi: PublishUi;
  onDismissError: () => void;
  onDismissPublish: () => void;
}

export default function StatusBanners({
  error,
  publishUi,
  onDismissError,
  onDismissPublish,
}: StatusBannersProps) {
  return (
    <>
      {error && (
        <div className="error-banner banner-row">
          <span>{error}</span>
          <button type="button" className="icon-btn" onClick={onDismissError}>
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
                onClick={onDismissPublish}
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
                onClick={onDismissPublish}
              >
                ✕
              </button>
            </>
          )}
        </div>
      )}
    </>
  );
}

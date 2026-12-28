import type { DeviceMode } from './Canvas';

interface EditorTopbarProps {
  pageName: string;
  publishedVersion: number | null;
  dirty: boolean;
  canUndo: boolean;
  canRedo: boolean;
  device: DeviceMode;
  saveText: string;
  saveClass: string;
  publishing: boolean;
  onBack: () => void;
  onUndo: () => void;
  onRedo: () => void;
  onDeviceChange: (device: DeviceMode) => void;
  onSave: () => void;
  onOpenAi: () => void;
  onOpenVersions: () => void;
  onPublish: () => void;
}

const DEVICES: [DeviceMode, string][] = [
  ['full', '桌面'],
  ['tablet', '平板'],
  ['mobile', '手机'],
];

export default function EditorTopbar({
  pageName,
  publishedVersion,
  dirty,
  canUndo,
  canRedo,
  device,
  saveText,
  saveClass,
  publishing,
  onBack,
  onUndo,
  onRedo,
  onDeviceChange,
  onSave,
  onOpenAi,
  onOpenVersions,
  onPublish,
}: EditorTopbarProps) {
  return (
    <header className="editor-topbar">
      <div className="topbar-left">
        <button
          type="button"
          className="icon-btn"
          title="返回列表"
          onClick={onBack}
        >
          ←
        </button>
        <strong className="page-name">{pageName || '未命名页面'}</strong>
        {publishedVersion ? (
          <span className="badge published">已发布 v{publishedVersion}</span>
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
          disabled={!canUndo}
          onClick={onUndo}
        >
          ↶
        </button>
        <button
          type="button"
          className="icon-btn"
          title="重做 (Shift+Cmd/Ctrl+Z)"
          disabled={!canRedo}
          onClick={onRedo}
        >
          ↷
        </button>
        <div className="device-switch">
          {DEVICES.map(([mode, label]) => (
            <button
              key={mode}
              type="button"
              className={device === mode ? 'active' : ''}
              onClick={() => onDeviceChange(mode)}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className="topbar-right">
        <span className={`save-status ${saveClass}`}>{saveText}</span>
        <button type="button" className="secondary-btn" onClick={onSave}>
          保存
        </button>
        <button type="button" className="secondary-btn" onClick={onOpenAi}>
          AI 生成
        </button>
        <button type="button" className="secondary-btn" onClick={onOpenVersions}>
          版本历史
        </button>
        <button
          type="button"
          className="btn-primary"
          disabled={publishing}
          onClick={onPublish}
        >
          {publishing ? '发布中…' : '发布'}
        </button>
      </div>
    </header>
  );
}

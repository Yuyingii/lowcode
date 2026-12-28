import { useState } from 'react';
import { api, errorText, type AiGenerateResult } from '../api/client';
import type { PageSchema } from '../types';

interface AiGenerateModalProps {
  onClose: () => void;
  onApply: (schema: PageSchema) => void;
}

export default function AiGenerateModal({
  onClose,
  onApply,
}: AiGenerateModalProps) {
  const [prompt, setPrompt] = useState('');
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<AiGenerateResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function handleGenerate() {
    const text = prompt.trim();
    if (!text || loading) return;
    setLoading(true);
    setError(null);
    setResult(null);
    try {
      const res = await api.aiGenerateSchema(text);
      setResult(res);
      if (!res.ok) {
        setError(
          `校验未通过（${res.attempts} 次尝试）：${res.errors.join('；')}`,
        );
      }
    } catch (err) {
      setError(errorText(err));
    } finally {
      setLoading(false);
    }
  }

  function handleApply() {
    if (!result?.schema) return;
    onApply(result.schema);
  }

  return (
    <div className="ai-modal-backdrop" onClick={onClose}>
      <div
        className="ai-modal"
        role="dialog"
        aria-label="AI 生成页面"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="ai-modal-head">
          <strong>AI 生成页面</strong>
          <button type="button" className="icon-btn" onClick={onClose}>
            ✕
          </button>
        </div>
        <div className="ai-modal-body">
          <textarea
            className="ai-textarea"
            placeholder="描述你想要的页面，例如：做一个大促 banner，标题「双 11」，一个立即参与按钮"
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            rows={4}
          />
          <p className="ai-hint">
            只会在已注册物料范围内生成；生成后会做校验，可先预览再应用。
          </p>
          {error && <p className="error-banner">{error}</p>}
          {result?.ok && result.schema && (
            <div className="ai-result">
              <p className="success-banner">
                生成成功（第 {result.attempts} 次尝试）
              </p>
              <pre className="ai-schema-preview">
                {JSON.stringify(result.schema, null, 2)}
              </pre>
            </div>
          )}
        </div>
        <div className="ai-modal-actions">
          <button
            type="button"
            className="secondary-btn"
            disabled={loading || !prompt.trim()}
            onClick={() => void handleGenerate()}
          >
            {loading ? '生成中…' : '生成'}
          </button>
          <button
            type="button"
            className="btn-primary"
            disabled={!result?.ok || !result.schema}
            onClick={handleApply}
          >
            应用到画布
          </button>
        </div>
      </div>
    </div>
  );
}

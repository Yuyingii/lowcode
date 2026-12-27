import { useEffect, useState } from 'react';
import { api, ApiError } from '../api/client';
import type { PageRecord, PageSchema } from '../types';

const EMPTY_SCHEMA: PageSchema = {
  version: '1.0.0',
  componentsMap: [],
  componentsTree: [
    {
      id: 'root',
      componentName: 'Page',
      props: {},
      children: [],
    },
  ],
};

function formatTime(value?: string): string {
  if (!value) return '-';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString('zh-CN', { hour12: false });
}

export default function PageList() {
  const [pages, setPages] = useState<PageRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [creating, setCreating] = useState(false);

  async function load() {
    setLoading(true);
    setError(null);
    try {
      setPages(await api.listPages());
    } catch (err) {
      setError(err instanceof ApiError ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed || creating) return;
    setCreating(true);
    setError(null);
    try {
      const page = await api.createPage(trimmed, EMPTY_SCHEMA);
      window.location.hash = `#/editor/${page.id}`;
    } catch (err) {
      setError(err instanceof ApiError ? err.message : String(err));
    } finally {
      setCreating(false);
    }
  }

  return (
    <div className="page-list-page">
      <header className="topbar">
        <strong>LowCode MVP</strong>
        <span className="topbar-sub">页面列表</span>
      </header>

      <main className="page-list">
        <form className="create-page" onSubmit={handleCreate}>
          <input
            type="text"
            placeholder="新页面名称"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
          <button type="submit" className="btn-primary" disabled={creating}>
            {creating ? '创建中…' : '新建页面'}
          </button>
        </form>

        {error && <p className="error-banner">{error}</p>}
        {loading && <p className="empty-hint">加载中…</p>}
        {!loading && pages.length === 0 && (
          <p className="empty-hint">还没有页面，先新建一个吧</p>
        )}

        <div className="page-grid">
          {pages.map((page) => (
            <a
              key={page.id}
              className="page-card"
              href={`#/editor/${page.id}`}
            >
              <div className="page-card-head">
                <strong>{page.name}</strong>
                {page.publishedVersion ? (
                  <span className="badge published">
                    已发布 v{page.publishedVersion}
                  </span>
                ) : (
                  <span className="badge draft">草稿</span>
                )}
              </div>
              <div className="page-card-meta">
                <span>更新于 {formatTime(page.updatedAt)}</span>
                <span className="page-id">{page.id}</span>
              </div>
            </a>
          ))}
        </div>
      </main>
    </div>
  );
}

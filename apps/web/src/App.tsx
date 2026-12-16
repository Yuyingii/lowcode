import { useEffect, useState } from 'react';
import { renderSchema } from './renderer';
import { registry } from './registry';
import type { PageRecord } from './types';

export default function App() {
  const [pages, setPages] = useState<PageRecord[]>([]);
  const [current, setCurrent] = useState<PageRecord | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    fetch('/api/pages')
      .then((r) => r.json())
      .then((rows: PageRecord[]) => {
        setPages(rows);
        if (rows[0]) setCurrent(rows[0]);
      });
  }, []);

  async function select(id: string) {
    setLoading(true);
    const res = await fetch(`/api/pages/${id}`);
    setCurrent(await res.json());
    setLoading(false);
  }

  return (
    <div className="app">
      <header className="topbar">
        <strong>LowCode MVP</strong>
        <select
          value={current?.id ?? ''}
          onChange={(e) => select(e.target.value)}
        >
          {pages.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
        {loading && <span>加载中…</span>}
      </header>

      <div className="preview">
        {current ? (
          renderSchema(current.schemaJson, registry)
        ) : (
          <p>还没有页面，先 POST /api/pages 建一个</p>
        )}
      </div>
    </div>
  );
}

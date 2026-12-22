import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { registry, renderSchema, type PageSchema } from '@lowcode/runtime';

const CSS = `
:root { font-family: system-ui, -apple-system, 'PingFang SC', sans-serif; color: #1f2a37; background: #f5f7fa; }
* { box-sizing: border-box; }
body { margin: 0; }
.page { display: flex; flex-direction: column; gap: 12px; }
.btn { border: 1px solid #d1d5db; border-radius: 6px; padding: 8px 16px; background: #fff; cursor: pointer; font-size: 14px; }
.btn-primary { background: #2563eb; border-color: #2563eb; color: #fff; }
`;

/**
 * 发布时（SSG）用同一个渲染器在 Node 里跑一遍：
 * schema → React 树 → renderToStaticMarkup → HTML
 */
export function renderPageHtml(schema: PageSchema): string {
  const content = renderSchema(schema, registry);
  const body =
    content === null
      ? ''
      : renderToStaticMarkup(createElement('div', { id: 'root' }, content));

  return `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>LowCode Page</title>
  <style>${CSS}</style>
</head>
<body>${body}</body>
</html>`;
}

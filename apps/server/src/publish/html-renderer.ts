import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import { registry, renderSchema, type PageSchema } from '@lowcode/runtime';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);

let runtimeCssPromise: Promise<string> | null = null;

/** 读取共享 runtime 包里的页面样式（发布产物 assets/runtime.css） */
export function loadRuntimeCss(): Promise<string> {
  if (!runtimeCssPromise) {
    runtimeCssPromise = readFile(
      require.resolve('@lowcode/runtime/runtime.css'),
      'utf8',
    );
  }
  return runtimeCssPromise;
}

/** 发布时（SSG）用同一个渲染器在 Node 里跑一遍：schema → React → HTML */
export function renderPageHtml(
  schema: PageSchema,
  title = 'LowCode Page',
): string {
  const content = renderSchema(schema, registry);
  const body =
    content === null
      ? ''
      : renderToString(createElement('div', { id: 'root' }, content));

  return `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${escapeHtml(title)}</title>
  <link rel="stylesheet" href="./assets/runtime.css" />
</head>
<body>${body}</body>
</html>`;
}

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

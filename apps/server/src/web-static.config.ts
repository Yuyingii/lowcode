import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

/** 生产模式前端构建产物目录（apps/web/dist），可用 WEB_DIST_DIR 覆盖 */
export const WEB_DIST_DIR =
  process.env.WEB_DIST_DIR ??
  fileURLToPath(new URL('../../web/dist', import.meta.url));

export function hasWebDist(): boolean {
  return existsSync(WEB_DIST_DIR);
}

import { join, resolve } from 'node:path';

export const STORAGE_DIR = resolve(
  process.env.STORAGE_DIR ?? join(process.cwd(), 'storage'),
);

export const ARTIFACT_URL_PREFIX = (
  process.env.ARTIFACT_URL_PREFIX ?? '/artifacts'
).replace(/\/+$/, '');

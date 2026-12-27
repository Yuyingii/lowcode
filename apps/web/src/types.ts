import type { PageSchema } from '@lowcode/runtime';

export type { ComponentsMapItem, PageSchema, SchemaNode } from '@lowcode/runtime';

export interface PageRecord {
  id: string;
  name: string;
  schemaJson: PageSchema;
  publishedVersion?: number | null;
  publishedAt?: string | null;
  createdAt?: string;
  updatedAt?: string;
}

export interface MaterialProp {
  name: string;
  title?: string;
  type: string;
  description?: string;
  default?: unknown;
  options?: string[];
}

export interface MaterialMeta {
  description?: string;
  container?: boolean;
  props: MaterialProp[];
}

export interface MaterialVersion {
  id: string;
  version: string;
  metaJson: MaterialMeta;
  createdAt?: string;
}

export interface MaterialRecord {
  id: string;
  code: string;
  name: string;
  latestVersion: string;
  versions: MaterialVersion[];
}

export type PublishStatus =
  | 'pending'
  | 'building'
  | 'uploaded'
  | 'published'
  | 'failed';

export interface PublishTaskRecord {
  id: string;
  pageId: string;
  version: number;
  status: PublishStatus;
  artifactUrl: string | null;
  error: string | null;
  recoveryCount: number;
  createdAt: string;
  updatedAt: string;
}

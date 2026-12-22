import type { PageSchema } from '@lowcode/runtime';

export type { ComponentsMapItem, PageSchema, SchemaNode } from '@lowcode/runtime';

export interface PageRecord {
  id: string;
  name: string;
  schemaJson: PageSchema;
  createdAt?: string;
  updatedAt?: string;
}

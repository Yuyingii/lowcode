import type {
  MaterialRecord,
  PageRecord,
  PageSchema,
  PublishTaskRecord,
} from '../types';

export class ApiError extends Error {
  status: number;
  errors?: { path: string; message: string }[];

  constructor(
    message: string,
    status: number,
    errors?: { path: string; message: string }[],
  ) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.errors = errors;
  }
}

export function errorText(err: unknown): string {
  return err instanceof ApiError ? err.message : String(err);
}

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, {
      ...init,
      headers: {
        'Content-Type': 'application/json',
        ...(init?.headers ?? {}),
      },
    });
  } catch {
    throw new ApiError('网络错误，请检查服务端是否启动', 0);
  }

  if (!res.ok) {
    let body: any = null;
    try {
      body = await res.json();
    } catch {
      // ignore non-json error body
    }
    const base =
      typeof body?.message === 'string'
        ? body.message
        : Array.isArray(body?.message)
          ? body.message.join('; ')
          : `${res.status} ${res.statusText}`;
    const errors = Array.isArray(body?.errors) ? body.errors : undefined;
    const detail =
      errors && errors.length > 0
        ? `${base}：${errors.map((e: any) => `${e.path || 'schema'} ${e.message}`).join('；')}`
        : base;
    throw new ApiError(detail, res.status, errors);
  }

  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

export interface AiGenerateResult {
  ok: boolean;
  schema: PageSchema | null;
  attempts: number;
  errors: string[];
}

export const api = {
  listPages: () => request<PageRecord[]>('/api/pages'),

  getPage: (id: string) => request<PageRecord>(`/api/pages/${id}`),

  createPage: (name: string, schema: PageSchema) =>
    request<PageRecord>('/api/pages', {
      method: 'POST',
      body: JSON.stringify({ name, schema }),
    }),

  updatePage: (id: string, schema: PageSchema, keepalive = false) =>
    request<PageRecord>(`/api/pages/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ schema }),
      keepalive,
    }),

  listMaterials: () => request<MaterialRecord[]>('/api/materials'),

  startPublish: (pageId: string) =>
    request<PublishTaskRecord>(`/api/pages/${pageId}/publish`, {
      method: 'POST',
    }),

  getPublishTask: (taskId: string) =>
    request<PublishTaskRecord>(`/api/publish-tasks/${taskId}`),

  listPublishTasks: (pageId: string) =>
    request<PublishTaskRecord[]>(`/api/pages/${pageId}/publish-tasks`),

  rollback: (pageId: string, version: number) =>
    request<{ pageId: string; version: number; artifactUrl: string }>(
      `/api/pages/${pageId}/rollback/${version}`,
      { method: 'POST' },
    ),

  aiGenerateSchema: (prompt: string) =>
    request<AiGenerateResult>('/api/ai/generate-schema', {
      method: 'POST',
      body: JSON.stringify({ prompt }),
    }),
};

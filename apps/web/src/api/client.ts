import type {
  MaterialRecord,
  PageRecord,
  PageSchema,
  PublishTaskRecord,
} from '../types';

export interface RpcErrorPayload {
  code?: number;
  errors?: { path: string; message: string }[];
  data?: unknown;
}

export class ApiError extends Error {
  status: number;
  code?: number;
  errors?: { path: string; message: string }[];
  data?: unknown;

  constructor(message: string, status: number, options?: RpcErrorPayload) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = options?.code;
    this.errors = options?.errors;
    this.data = options?.data;
  }
}

export function errorText(err: unknown): string {
  return err instanceof ApiError ? err.message : String(err);
}

function formatErrors(
  message: string,
  errors?: { path: string; message: string }[],
): string {
  if (!errors || errors.length === 0) return message;
  return `${message}：${errors
    .map((e) => `${e.path || 'schema'} ${e.message}`)
    .join('；')}`;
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

  let body: any = null;
  try {
    body = await res.json();
  } catch {
    // ignore non-json body
  }

  if (!res.ok) {
    const base =
      typeof body?.message === 'string'
        ? body.message
        : Array.isArray(body?.message)
          ? body.message.join('; ')
          : `${res.status} ${res.statusText}`;
    const errors = Array.isArray(body?.data?.errors)
      ? body.data.errors
      : Array.isArray(body?.errors)
        ? body.errors
        : undefined;
    throw new ApiError(formatErrors(base, errors), res.status, {
      code: typeof body?.code === 'number' ? body.code : undefined,
      errors,
      data: body?.data,
    });
  }

  // 统一 RPC 响应：{ code: 0, message: 'ok', data }
  if (body && typeof body === 'object' && 'code' in body) {
    if (body.code !== 0) {
      const errors = Array.isArray(body.data?.errors)
        ? body.data.errors
        : undefined;
      const message =
        typeof body.message === 'string' ? body.message : '请求失败';
      throw new ApiError(formatErrors(message, errors), res.status, {
        code: body.code,
        errors,
        data: body.data,
      });
    }
    return body.data as T;
  }

  return body as T;
}
export interface AiGenerateResult {
  ok: boolean;
  schema: PageSchema | null;
  attempts: number;
  errors: string[];
}

export const api = {
  listPages: () =>
    request<PageRecord[]>('/api/page/list', {
      method: 'POST',
      body: JSON.stringify({}),
    }),

  getPage: (id: string) =>
    request<PageRecord>('/api/page/detail', {
      method: 'POST',
      body: JSON.stringify({ id }),
    }),

  createPage: (name: string, schema: PageSchema) =>
    request<PageRecord>('/api/page/create', {
      method: 'POST',
      body: JSON.stringify({ name, schema }),
    }),

  updatePage: (id: string, schema: PageSchema, keepalive = false) =>
    request<PageRecord>('/api/page/update', {
      method: 'POST',
      body: JSON.stringify({ id, schema }),
      keepalive,
    }),

  listMaterials: () =>
    request<MaterialRecord[]>('/api/material/list', {
      method: 'POST',
      body: JSON.stringify({}),
    }),

  startPublish: (pageId: string) =>
    request<PublishTaskRecord>('/api/page/publish', {
      method: 'POST',
      body: JSON.stringify({ id: pageId }),
    }),

  getPublishTask: (taskId: string) =>
    request<PublishTaskRecord>('/api/publish/getTask', {
      method: 'POST',
      body: JSON.stringify({ id: taskId }),
    }),

  listPublishTasks: (pageId: string) =>
    request<PublishTaskRecord[]>('/api/page/listPublishTasks', {
      method: 'POST',
      body: JSON.stringify({ id: pageId }),
    }),

  rollback: (pageId: string, version: number) =>
    request<{ pageId: string; version: number; artifactUrl: string }>(
      '/api/page/rollback',
      {
        method: 'POST',
        body: JSON.stringify({ id: pageId, version }),
      },
    ),

  aiGenerateSchema: (prompt: string) =>
    request<AiGenerateResult>('/api/ai/generateSchema', {
      method: 'POST',
      body: JSON.stringify({ prompt }),
    }),
};

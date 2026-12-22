import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PublishProcessor } from './publish.processor.js';

const PAGE_ID = 'page-1';
const TASK_ID = 'task-1';

const schema = {
  version: '1.0.0',
  componentsMap: [{ componentName: 'Text', version: '1.0.0' }],
  componentsTree: [
    {
      id: 'root',
      componentName: 'Page',
      props: {},
      children: [
        { id: 'n1', componentName: 'Text', props: { text: '你好' } },
      ],
    },
  ],
};

function createMocks() {
  const tx = {
    publishTask: { updateMany: vi.fn() },
    page: { update: vi.fn() },
  };
  const prisma = {
    publishTask: {
      findUnique: vi.fn(),
      updateMany: vi.fn(),
    },
    pageVersion: {
      findUnique: vi.fn(),
    },
    page: {
      findUnique: vi.fn(),
    },
    $transaction: vi.fn(async (fn: (client: typeof tx) => Promise<unknown>) =>
      fn(tx),
    ),
    tx,
  };
  const storage = { putArtifact: vi.fn() };
  return { prisma, storage };
}

function createJob(overrides: Record<string, unknown> = {}) {
  return {
    data: { taskId: TASK_ID },
    opts: { attempts: 3 },
    attemptsMade: 0,
    ...overrides,
  } as any;
}

describe('PublishProcessor', () => {
  let mocks: ReturnType<typeof createMocks>;
  let processor: PublishProcessor;

  beforeEach(() => {
    mocks = createMocks();
    processor = new PublishProcessor(
      mocks.prisma as any,
      mocks.storage as any,
    );
  });

  it('非 pending 任务直接跳过（幂等）', async () => {
    mocks.prisma.publishTask.findUnique.mockResolvedValue({
      id: TASK_ID,
      pageId: PAGE_ID,
      version: 1,
      status: 'published',
    });

    await expect(processor.process(createJob())).resolves.toEqual({
      skipped: true,
    });
    expect(mocks.prisma.publishTask.updateMany).not.toHaveBeenCalled();
    expect(mocks.storage.putArtifact).not.toHaveBeenCalled();
  });

  it('状态已被其他执行者推进时跳过', async () => {
    mocks.prisma.publishTask.findUnique.mockResolvedValue({
      id: TASK_ID,
      pageId: PAGE_ID,
      version: 1,
      status: 'pending',
    });
    mocks.prisma.publishTask.updateMany.mockResolvedValue({ count: 0 });

    await expect(processor.process(createJob())).resolves.toEqual({
      skipped: true,
    });
    expect(mocks.storage.putArtifact).not.toHaveBeenCalled();
  });

  it('happy path：SSG 生成 HTML + CSS，存储产物，状态流转到 published', async () => {
    mocks.prisma.publishTask.findUnique.mockResolvedValue({
      id: TASK_ID,
      pageId: PAGE_ID,
      version: 1,
      status: 'pending',
    });
    mocks.prisma.publishTask.updateMany.mockResolvedValue({ count: 1 });
    mocks.prisma.pageVersion.findUnique.mockResolvedValue({
      schemaJson: schema,
    });
    mocks.prisma.page.findUnique.mockResolvedValue({ name: '测试页' });
    mocks.prisma.tx.publishTask.updateMany.mockResolvedValue({ count: 1 });
    mocks.prisma.tx.page.update.mockResolvedValue({});
    mocks.storage.putArtifact.mockResolvedValue({
      artifactUrl: '/artifacts/pages/page-1/1/index.html',
    });

    const result = await processor.process(createJob());

    expect(result).toEqual({
      artifactUrl: '/artifacts/pages/page-1/1/index.html',
    });
    expect(mocks.storage.putArtifact).toHaveBeenCalledTimes(1);
    const putArg = mocks.storage.putArtifact.mock.calls[0][0] as {
      pageId: string;
      version: number;
      files: { path: string; content: string }[];
    };
    expect(putArg.pageId).toBe(PAGE_ID);
    expect(putArg.version).toBe(1);
    expect(putArg.files.map((f) => f.path)).toEqual([
      'index.html',
      'assets/runtime.css',
    ]);
    const html = putArg.files[0].content;
    expect(html).toContain('<title>测试页</title>');
    expect(html).toContain('./assets/runtime.css');
    expect(html).toContain('你好');
    expect(putArg.files[1].content).toContain('.page');
    expect(mocks.prisma.publishTask.updateMany).toHaveBeenNthCalledWith(1, {
      where: { id: TASK_ID, status: 'pending' },
      data: { status: 'building', error: null },
    });
    expect(mocks.prisma.publishTask.updateMany).toHaveBeenNthCalledWith(2, {
      where: { id: TASK_ID, status: 'building' },
      data: {
        status: 'uploaded',
        artifactUrl: '/artifacts/pages/page-1/1/index.html',
      },
    });
    expect(mocks.prisma.tx.publishTask.updateMany).toHaveBeenCalledWith({
      where: { id: TASK_ID, status: 'uploaded' },
      data: { status: 'published' },
    });
    expect(mocks.prisma.tx.page.update).toHaveBeenCalledWith({
      where: { id: PAGE_ID },
      data: { publishedVersion: 1, publishedAt: expect.any(Date) },
    });
  });

  it('非最后一次失败：building 退回 pending 并记录 error', async () => {
    mocks.prisma.publishTask.findUnique.mockResolvedValue({
      id: TASK_ID,
      pageId: PAGE_ID,
      version: 1,
      status: 'pending',
    });
    mocks.prisma.publishTask.updateMany.mockResolvedValue({ count: 1 });
    mocks.prisma.pageVersion.findUnique.mockResolvedValue(null);

    await expect(processor.process(createJob())).rejects.toThrow(
      'page version not found',
    );
    expect(mocks.prisma.publishTask.updateMany).toHaveBeenLastCalledWith({
      where: { id: TASK_ID, status: 'building' },
      data: {
        status: 'pending',
        error: 'page version not found: page-1@1',
      },
    });
  });

  it('最后一次失败：任务标记 failed 并记录 error', async () => {
    mocks.prisma.publishTask.findUnique.mockResolvedValue({
      id: TASK_ID,
      pageId: PAGE_ID,
      version: 1,
      status: 'pending',
    });
    mocks.prisma.publishTask.updateMany.mockResolvedValue({ count: 1 });
    mocks.prisma.pageVersion.findUnique.mockResolvedValue(null);

    await expect(
      processor.process(createJob({ attemptsMade: 2 })),
    ).rejects.toThrow('page version not found');
    expect(mocks.prisma.publishTask.updateMany).toHaveBeenLastCalledWith({
      where: {
        id: TASK_ID,
        status: { in: ['pending', 'building', 'uploaded'] },
      },
      data: {
        status: 'failed',
        error: 'page version not found: page-1@1',
      },
    });
  });
});

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MAX_RECOVERIES } from './publish.constants.js';
import { PublishCompensationService } from './publish-compensation.service.js';

function createMocks() {
  const tx = {
    publishTask: { updateMany: vi.fn() },
    page: { update: vi.fn() },
  };
  const prisma = {
    publishTask: {
      findMany: vi.fn(),
      updateMany: vi.fn(),
    },
    $transaction: vi.fn(async (fn: (client: typeof tx) => Promise<unknown>) =>
      fn(tx),
    ),
    tx,
  };
  const queue = { add: vi.fn() };
  return { prisma, queue };
}

describe('PublishCompensationService', () => {
  let mocks: ReturnType<typeof createMocks>;
  let service: PublishCompensationService;

  beforeEach(() => {
    mocks = createMocks();
    service = new PublishCompensationService(
      mocks.prisma as any,
      mocks.queue as any,
    );
  });

  it('超时 pending 任务重新入队', async () => {
    mocks.prisma.publishTask.findMany.mockImplementation(
      async ({ where }: any) =>
        where.status === 'pending'
          ? [{ id: 'task-1', recoveryCount: 0 }]
          : [],
    );
    mocks.queue.add.mockResolvedValue({});

    await service.compensate();

    expect(mocks.queue.add).toHaveBeenCalledWith(
      'publish-page',
      { taskId: 'task-1' },
      expect.objectContaining({ jobId: 'task-1:recover:0' }),
    );
  });

  it('超时 building 任务重置 pending、recoveryCount+1 并重新入队', async () => {
    mocks.prisma.publishTask.findMany.mockImplementation(
      async ({ where }: any) =>
        where.status === 'building'
          ? [{ id: 'task-2', recoveryCount: 1 }]
          : [],
    );
    mocks.prisma.publishTask.updateMany.mockResolvedValue({ count: 1 });
    mocks.queue.add.mockResolvedValue({});

    await service.compensate();

    expect(mocks.prisma.publishTask.updateMany).toHaveBeenCalledWith({
      where: {
        id: 'task-2',
        status: 'building',
        updatedAt: { lt: expect.any(Date) },
      },
      data: {
        status: 'pending',
        recoveryCount: { increment: 1 },
        error: '补偿：building 超时，重置后重新入队',
      },
    });
    expect(mocks.queue.add).toHaveBeenCalledWith(
      'publish-page',
      { taskId: 'task-2' },
      expect.objectContaining({ jobId: 'task-2:recover:2' }),
    );
  });

  it('building 恢复次数超过上限时标记 failed，不再入队', async () => {
    mocks.prisma.publishTask.findMany.mockImplementation(
      async ({ where }: any) =>
        where.status === 'building'
          ? [{ id: 'task-3', recoveryCount: MAX_RECOVERIES }]
          : [],
    );
    mocks.prisma.publishTask.updateMany.mockResolvedValue({ count: 1 });

    await service.compensate();

    expect(mocks.prisma.publishTask.updateMany).toHaveBeenCalledWith({
      where: {
        id: 'task-3',
        status: 'building',
        updatedAt: { lt: expect.any(Date) },
      },
      data: {
        status: 'failed',
        error: `补偿：building 超时且恢复次数超过上限（${MAX_RECOVERIES}）`,
      },
    });
    expect(mocks.queue.add).not.toHaveBeenCalled();
  });

  it('超时 uploaded 任务补 finalize：published + 切发布指针', async () => {
    mocks.prisma.publishTask.findMany.mockImplementation(
      async ({ where }: any) =>
        where.status === 'uploaded'
          ? [{ id: 'task-4', pageId: 'page-1', version: 3 }]
          : [],
    );
    mocks.prisma.tx.publishTask.updateMany.mockResolvedValue({ count: 1 });
    mocks.prisma.tx.page.update.mockResolvedValue({});

    await service.compensate();

    expect(mocks.prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(mocks.prisma.tx.publishTask.updateMany).toHaveBeenCalledWith({
      where: {
        id: 'task-4',
        status: 'uploaded',
        updatedAt: { lt: expect.any(Date) },
      },
      data: { status: 'published' },
    });
    expect(mocks.prisma.tx.page.update).toHaveBeenCalledWith({
      where: { id: 'page-1' },
      data: {
        publishedVersion: 3,
        publishedAt: expect.any(Date),
      },
    });
  });

  it('条件更新未命中时 uploaded 不更新页面指针', async () => {
    mocks.prisma.publishTask.findMany.mockImplementation(
      async ({ where }: any) =>
        where.status === 'uploaded'
          ? [{ id: 'task-4', pageId: 'page-1', version: 3 }]
          : [],
    );
    mocks.prisma.tx.publishTask.updateMany.mockResolvedValue({ count: 0 });

    await service.compensate();

    expect(mocks.prisma.tx.page.update).not.toHaveBeenCalled();
  });
});

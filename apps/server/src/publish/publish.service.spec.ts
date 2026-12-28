import { beforeEach, describe, expect, it, vi } from 'vitest';
import { RpcErrorCode, RpcException } from '../common/rpc/index.js';
import { PublishService } from './publish.service.js';

async function expectRpcError(
  action: Promise<unknown>,
  code: RpcErrorCode,
  status: number,
): Promise<void> {
  const err = await action.then(
    () => null,
    (e) => e,
  );
  expect(err).toBeInstanceOf(RpcException);
  expect((err as RpcException).code).toBe(code);
  expect((err as RpcException).getStatus()).toBe(status);
}

const PAGE_ID = 'page-1';

function createMocks() {
  const prisma = {
    page: {
      findUnique: vi.fn(),
      update: vi.fn(),
    },
    pageVersion: {
      findFirst: vi.fn(),
      findUnique: vi.fn(),
      create: vi.fn(),
    },
    publishTask: {
      findFirst: vi.fn(),
      findUnique: vi.fn(),
      findMany: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
    },
    $transaction: vi.fn(),
  };
  prisma.$transaction.mockImplementation(
    async (fn: (tx: typeof prisma) => Promise<unknown>) => fn(prisma),
  );

  const queue = { add: vi.fn() };
  const redisLock = {
    acquire: vi.fn(),
    release: vi.fn(),
  };
  const schemaValidation = { validate: vi.fn() };

  return { prisma, queue, redisLock, schemaValidation };
}

describe('PublishService', () => {
  let mocks: ReturnType<typeof createMocks>;
  let service: PublishService;

  beforeEach(() => {
    mocks = createMocks();
    mocks.redisLock.acquire.mockResolvedValue('token-1');
    mocks.redisLock.release.mockResolvedValue(true);
    mocks.schemaValidation.validate.mockResolvedValue(undefined);
    service = new PublishService(
      mocks.prisma as any,
      mocks.queue as any,
      mocks.redisLock as any,
      mocks.schemaValidation as any,
    );
  });

  describe('startPublish', () => {
    it('拿不到锁时返回 409，不访问数据库', async () => {
      mocks.redisLock.acquire.mockResolvedValue(null);

      await expectRpcError(
        service.startPublish(PAGE_ID),
        RpcErrorCode.PUBLISH_IN_PROGRESS,
        409,
      );
      expect(mocks.prisma.page.findUnique).not.toHaveBeenCalled();
      expect(mocks.redisLock.release).not.toHaveBeenCalled();
    });

    it('页面不存在时返回 404 并释放锁', async () => {
      mocks.prisma.page.findUnique.mockResolvedValue(null);

      await expectRpcError(
        service.startPublish(PAGE_ID),
        RpcErrorCode.PAGE_NOT_FOUND,
        404,
      );
      expect(mocks.redisLock.release).toHaveBeenCalledWith(
        expect.stringContaining(PAGE_ID),
        'token-1',
      );
    });

    it('schema 校验失败时不创建任务并释放锁', async () => {
      mocks.prisma.page.findUnique.mockResolvedValue({
        id: PAGE_ID,
        schemaJson: {},
      });
      mocks.schemaValidation.validate.mockRejectedValue(
        new RpcException(RpcErrorCode.SCHEMA_INVALID, 'schema 校验失败', 400),
      );

      await expectRpcError(
        service.startPublish(PAGE_ID),
        RpcErrorCode.SCHEMA_INVALID,
        400,
      );
      expect(mocks.prisma.$transaction).not.toHaveBeenCalled();
      expect(mocks.prisma.publishTask.create).not.toHaveBeenCalled();
      expect(mocks.redisLock.release).toHaveBeenCalledTimes(1);
    });

    it('已有进行中任务时返回 409', async () => {
      mocks.prisma.page.findUnique.mockResolvedValue({
        id: PAGE_ID,
        schemaJson: {},
      });
      mocks.prisma.publishTask.findFirst.mockResolvedValue({
        id: 'task-running',
        status: 'building',
      });

      await expectRpcError(
        service.startPublish(PAGE_ID),
        RpcErrorCode.PUBLISH_IN_PROGRESS,
        409,
      );
      expect(mocks.prisma.$transaction).not.toHaveBeenCalled();
      expect(mocks.redisLock.release).toHaveBeenCalledTimes(1);
    });

    it('成功发布：创建快照 + pending 任务并投递队列', async () => {
      mocks.prisma.page.findUnique.mockResolvedValue({
        id: PAGE_ID,
        schemaJson: { componentsTree: [] },
      });
      mocks.prisma.publishTask.findFirst.mockResolvedValue(null);
      mocks.prisma.pageVersion.findFirst.mockResolvedValue({ version: 2 });
      mocks.prisma.pageVersion.create.mockResolvedValue({ id: 'pv-3' });
      mocks.prisma.publishTask.create.mockResolvedValue({
        id: 'task-1',
        pageId: PAGE_ID,
        version: 3,
        status: 'pending',
      });
      mocks.queue.add.mockResolvedValue({});

      const result = await service.startPublish(PAGE_ID);

      expect(result).toMatchObject({ id: 'task-1', version: 3 });
      expect(mocks.prisma.pageVersion.create).toHaveBeenCalledWith({
        data: {
          pageId: PAGE_ID,
          version: 3,
          schemaJson: { componentsTree: [] },
        },
      });
      expect(mocks.queue.add).toHaveBeenCalledWith(
        'publish-page',
        { taskId: 'task-1' },
        expect.objectContaining({
          jobId: 'task-1',
          attempts: 3,
        }),
      );
      expect(mocks.redisLock.release).toHaveBeenCalledTimes(1);
    });

    it('入队失败时记录 error 并继续抛出异常，同时释放锁', async () => {
      mocks.prisma.page.findUnique.mockResolvedValue({
        id: PAGE_ID,
        schemaJson: {},
      });
      mocks.prisma.publishTask.findFirst.mockResolvedValue(null);
      mocks.prisma.pageVersion.findFirst.mockResolvedValue(null);
      mocks.prisma.pageVersion.create.mockResolvedValue({});
      mocks.prisma.publishTask.create.mockResolvedValue({
        id: 'task-1',
        pageId: PAGE_ID,
        version: 1,
        status: 'pending',
      });
      mocks.queue.add.mockRejectedValue(new Error('redis down'));
      mocks.prisma.publishTask.update.mockResolvedValue({});

      await expect(service.startPublish(PAGE_ID)).rejects.toThrow(
        'redis down',
      );
      expect(mocks.prisma.publishTask.update).toHaveBeenCalledWith({
        where: { id: 'task-1' },
        data: { error: 'redis down' },
      });
      expect(mocks.redisLock.release).toHaveBeenCalledTimes(1);
    });
  });

  describe('rollback', () => {
    it('拿不到锁时返回 409', async () => {
      mocks.redisLock.acquire.mockResolvedValue(null);

      await expectRpcError(
        service.rollback(PAGE_ID, 2),
        RpcErrorCode.PUBLISH_IN_PROGRESS,
        409,
      );
    });

    it('页面不存在时返回 404 并释放锁', async () => {
      mocks.prisma.page.findUnique.mockResolvedValue(null);

      await expectRpcError(
        service.rollback(PAGE_ID, 2),
        RpcErrorCode.PAGE_NOT_FOUND,
        404,
      );
      expect(mocks.redisLock.release).toHaveBeenCalledTimes(1);
    });

    it('有进行中发布任务时拒绝回滚', async () => {
      mocks.prisma.page.findUnique.mockResolvedValue({ id: PAGE_ID });
      mocks.prisma.publishTask.findFirst.mockResolvedValue({
        id: 'task-running',
        status: 'building',
      });

      await expectRpcError(
        service.rollback(PAGE_ID, 2),
        RpcErrorCode.PUBLISH_IN_PROGRESS,
        409,
      );
      expect(mocks.prisma.page.update).not.toHaveBeenCalled();
      expect(mocks.redisLock.release).toHaveBeenCalledTimes(1);
    });

    it('目标版本不存在时返回 404', async () => {
      mocks.prisma.page.findUnique.mockResolvedValue({ id: PAGE_ID });
      mocks.prisma.publishTask.findFirst.mockResolvedValue(null);
      mocks.prisma.pageVersion.findUnique.mockResolvedValue(null);

      await expectRpcError(
        service.rollback(PAGE_ID, 9),
        RpcErrorCode.PAGE_VERSION_NOT_FOUND,
        404,
      );
      expect(mocks.redisLock.release).toHaveBeenCalledTimes(1);
    });

    it('目标版本未发布或产物缺失时返回 404', async () => {
      mocks.prisma.page.findUnique.mockResolvedValue({ id: PAGE_ID });
      mocks.prisma.pageVersion.findUnique.mockResolvedValue({ id: 'pv-2' });
      mocks.prisma.publishTask.findFirst
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce({ artifactUrl: null });

      await expectRpcError(
        service.rollback(PAGE_ID, 2),
        RpcErrorCode.PUBLISH_NOT_FOUND,
        404,
      );
    });

    it('成功回滚：更新发布指针并返回旧版本 artifactUrl', async () => {
      mocks.prisma.page.findUnique.mockResolvedValue({ id: PAGE_ID });
      mocks.prisma.publishTask.findFirst
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce({
          artifactUrl: '/artifacts/pages/page-1/2/index.html',
        });
      mocks.prisma.pageVersion.findUnique.mockResolvedValue({ id: 'pv-2' });
      mocks.prisma.page.update.mockResolvedValue({
        id: PAGE_ID,
        publishedVersion: 2,
      });

      const result = await service.rollback(PAGE_ID, 2);

      expect(result).toEqual({
        pageId: PAGE_ID,
        version: 2,
        artifactUrl: '/artifacts/pages/page-1/2/index.html',
      });
      expect(mocks.prisma.page.update).toHaveBeenCalledWith({
        where: { id: PAGE_ID },
        data: { publishedVersion: 2, publishedAt: expect.any(Date) },
      });
      expect(mocks.redisLock.release).toHaveBeenCalledTimes(1);
    });
  });
});

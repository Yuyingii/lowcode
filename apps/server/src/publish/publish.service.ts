import { HttpStatus, Injectable } from '@nestjs/common';
import { RpcErrorCode, RpcException } from '../common/rpc/index.js';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import { PrismaService } from '../prisma/prisma.service.js';
import { SchemaValidationService } from '../pages/schema-validation.service.js';
import { RedisLockService } from '../redis/redis-lock.service.js';
import {
  PUBLISH_LOCK_PREFIX,
  PUBLISH_LOCK_TTL_MS,
  PUBLISH_QUEUE,
} from './publish.constants.js';

@Injectable()
export class PublishService {
  constructor(
    private readonly prisma: PrismaService,
    @InjectQueue(PUBLISH_QUEUE) private readonly queue: Queue,
    private readonly redisLock: RedisLockService,
    private readonly schemaValidation: SchemaValidationService,
  ) {}

  /**
   * 发起发布：
   * 1) Redis 锁（防并发发起）
   * 2) 校验页面存在 + schema
   * 3) 事务：PageVersion 快照 + PublishTask(pending)
   * 4) 入队
   */
  async startPublish(pageId: string) {
    const lockKey = `${PUBLISH_LOCK_PREFIX}${pageId}`;
    const token = await this.redisLock.acquire(lockKey, PUBLISH_LOCK_TTL_MS);
    if (!token) {
      throw new RpcException(
        RpcErrorCode.PUBLISH_IN_PROGRESS,
        '该页面正在发布中，请稍后重试',
        HttpStatus.CONFLICT,
      );
    }

    try {
      const page = await this.prisma.page.findUnique({
        where: { id: pageId },
      });
      if (!page) {
        throw new RpcException(
          RpcErrorCode.PAGE_NOT_FOUND,
          `page ${pageId} not found`,
          HttpStatus.NOT_FOUND,
        );
      }

      await this.schemaValidation.validate(
        page.schemaJson as unknown as Record<string, unknown>,
      );

      // 幂等：同一页面已有进行中的任务时，不允许再发
      const running = await this.prisma.publishTask.findFirst({
        where: {
          pageId,
          status: { in: ['pending', 'building', 'uploaded'] },
        },
      });
      if (running) {
        throw new RpcException(
          RpcErrorCode.PUBLISH_IN_PROGRESS,
          `该页面已有进行中的发布任务（${running.status}）`,
          HttpStatus.CONFLICT,
        );
      }

      const task = await this.prisma.$transaction(async (tx) => {
        const last = await tx.pageVersion.findFirst({
          where: { pageId },
          orderBy: { version: 'desc' },
          select: { version: true },
        });
        const version = (last?.version ?? 0) + 1;

        await tx.pageVersion.create({
          data: { pageId, version, schemaJson: page.schemaJson as object },
        });
        return tx.publishTask.create({
          data: { pageId, version, status: 'pending' },
        });
      });

      try {
        await this.queue.add(
          'publish-page',
          { taskId: task.id },
          {
            jobId: task.id,
            attempts: 3,
            backoff: { type: 'exponential', delay: 2000 },
            removeOnComplete: 100,
            removeOnFail: 100,
          },
        );
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        await this.prisma.publishTask
          .update({ where: { id: task.id }, data: { error: message } })
          .catch(() => undefined);
        throw err;
      }

      return task;
    } finally {
      await this.redisLock.release(lockKey, token);
    }
  }

  async getTask(id: string) {
    const task = await this.prisma.publishTask.findUnique({ where: { id } });
    if (!task) {
      throw new RpcException(
        RpcErrorCode.PUBLISH_TASK_NOT_FOUND,
        `publish task ${id} not found`,
        HttpStatus.NOT_FOUND,
      );
    }
    return task;
  }

  async listTasks(pageId: string) {
    return this.prisma.publishTask.findMany({
      where: { pageId },
      orderBy: { createdAt: 'desc' },
    });
  }

  async getPublished(pageId: string) {
    const page = await this.prisma.page.findUnique({ where: { id: pageId } });
    if (!page) {
      throw new RpcException(
        RpcErrorCode.PAGE_NOT_FOUND,
        `page ${pageId} not found`,
        HttpStatus.NOT_FOUND,
      );
    }
    if (!page.publishedVersion) {
      throw new RpcException(
        RpcErrorCode.PUBLISH_NOT_FOUND,
        '页面尚未发布',
        HttpStatus.NOT_FOUND,
      );
    }
    const task = await this.prisma.publishTask.findFirst({
      where: {
        pageId,
        version: page.publishedVersion,
        status: 'published',
      },
      select: { artifactUrl: true },
    });
    if (!task?.artifactUrl) {
      throw new RpcException(
        RpcErrorCode.ARTIFACT_NOT_FOUND,
        '发布产物不存在',
        HttpStatus.NOT_FOUND,
      );
    }
    return {
      pageId,
      version: page.publishedVersion,
      artifactUrl: task.artifactUrl,
    };
  }

  async rollback(pageId: string, version: number) {
    const lockKey = `${PUBLISH_LOCK_PREFIX}${pageId}`;
    const token = await this.redisLock.acquire(lockKey, PUBLISH_LOCK_TTL_MS);
    if (!token) {
      throw new RpcException(
        RpcErrorCode.PUBLISH_IN_PROGRESS,
        '该页面正在发布中，暂不能回滚',
        HttpStatus.CONFLICT,
      );
    }

    try {
      const page = await this.prisma.page.findUnique({ where: { id: pageId } });
      if (!page) {
        throw new RpcException(
          RpcErrorCode.PAGE_NOT_FOUND,
          `page ${pageId} not found`,
          HttpStatus.NOT_FOUND,
        );
      }

      const running = await this.prisma.publishTask.findFirst({
        where: {
          pageId,
          status: { in: ['pending', 'building', 'uploaded'] },
        },
        select: { id: true, status: true },
      });
      if (running) {
        throw new RpcException(
          RpcErrorCode.PUBLISH_IN_PROGRESS,
          `该页面有进行中的发布任务（${running.status}），暂不能回滚`,
          HttpStatus.CONFLICT,
        );
      }

      const pageVersion = await this.prisma.pageVersion.findUnique({
        where: { pageId_version: { pageId, version } },
        select: { id: true },
      });
      if (!pageVersion) {
        throw new RpcException(
          RpcErrorCode.PAGE_VERSION_NOT_FOUND,
          `页面版本 ${version} 不存在`,
          HttpStatus.NOT_FOUND,
        );
      }

      const task = await this.prisma.publishTask.findFirst({
        where: { pageId, version, status: 'published' },
        select: { artifactUrl: true },
      });
      if (!task?.artifactUrl) {
        throw new RpcException(
          RpcErrorCode.PUBLISH_NOT_FOUND,
          `版本 ${version} 未发布或产物不存在，无法回滚`,
          HttpStatus.NOT_FOUND,
        );
      }

      const updated = await this.prisma.page.update({
        where: { id: pageId },
        data: { publishedVersion: version, publishedAt: new Date() },
      });
      return {
        pageId,
        version: updated.publishedVersion,
        artifactUrl: task.artifactUrl,
      };
    } finally {
      await this.redisLock.release(lockKey, token);
    }
  }
}

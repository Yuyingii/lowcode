import {
  ConflictException,
  Injectable,
  NotFoundException,
  OnModuleDestroy,
} from '@nestjs/common';
import { InjectQueue } from '@nestjs/bullmq';
import { Redis } from 'ioredis';
import { Queue } from 'bullmq';
import { PrismaService } from '../prisma/prisma.service.js';
import {
  PUBLISH_LOCK_PREFIX,
  PUBLISH_LOCK_TTL_MS,
  PUBLISH_QUEUE,
} from './publish.constants.js';

@Injectable()
export class PublishService implements OnModuleDestroy {
  private readonly redis: Redis;

  constructor(
    private readonly prisma: PrismaService,
    @InjectQueue(PUBLISH_QUEUE) private readonly queue: Queue,
  ) {
    this.redis = new Redis({ host: 'localhost', port: 6379 });
  }

  async onModuleDestroy() {
    this.redis.disconnect();
  }

  /**
   * 发起发布：
   * 1) Redis 锁（防并发发起）
   * 2) 校验页面存在 / 无进行中任务
   * 3) 事务：PageVersion 快照 + PublishTask(pending)
   * 4) 入队
   */
  async startPublish(pageId: string) {
    const lockKey = `${PUBLISH_LOCK_PREFIX}${pageId}`;
    const token = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    const locked = await this.redis.set(
      lockKey,
      token,
      'PX',
      PUBLISH_LOCK_TTL_MS,
      'NX',
    );
    if (locked !== 'OK') {
      throw new ConflictException('该页面正在发布中，请稍后重试');
    }

    try {
      const page = await this.prisma.page.findUnique({
        where: { id: pageId },
      });
      if (!page) throw new NotFoundException(`page ${pageId} not found`);

      // 幂等：同一页面已有进行中的任务时，不允许再发
      const running = await this.prisma.publishTask.findFirst({
        where: {
          pageId,
          status: { in: ['pending', 'building', 'uploaded'] },
        },
      });
      if (running) {
        throw new ConflictException(
          `该页面已有进行中的发布任务（${running.status}）`,
        );
      }

      const last = await this.prisma.pageVersion.findFirst({
        where: { pageId },
        orderBy: { version: 'desc' },
      });
      const version = (last?.version ?? 0) + 1;

      const task = await this.prisma.$transaction(async (tx) => {
        await tx.pageVersion.create({
          data: { pageId, version, schemaJson: page.schemaJson as object },
        });
        return tx.publishTask.create({
          data: { pageId, version, status: 'pending' },
        });
      });

      await this.queue.add(
        'publish-page',
        { taskId: task.id },
        {
          attempts: 3,
          backoff: { type: 'exponential', delay: 2000 },
          removeOnComplete: 100,
          removeOnFail: 100,
        },
      );

      return task;
    } finally {
      const current = await this.redis.get(lockKey);
      if (current === token) {
        await this.redis.del(lockKey);
      }
    }
  }

  async getTask(id: string) {
    const task = await this.prisma.publishTask.findUnique({ where: { id } });
    if (!task) throw new NotFoundException(`publish task ${id} not found`);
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
    if (!page) throw new NotFoundException(`page ${pageId} not found`);
    if (!page.publishedVersion) {
      throw new NotFoundException('页面尚未发布');
    }
    return {
      pageId,
      version: page.publishedVersion,
      artifactUrl: `/artifacts/pages/${pageId}/${page.publishedVersion}/index.html`,
    };
  }

  async rollback(pageId: string, version: number) {
    const task = await this.prisma.publishTask.findFirst({
      where: { pageId, version, status: 'published' },
    });
    if (!task) {
      throw new NotFoundException(`未找到已发布的版本 ${version}`);
    }
    const page = await this.prisma.page.update({
      where: { id: pageId },
      data: { publishedVersion: version, publishedAt: new Date() },
    });
    return { pageId, version: page.publishedVersion };
  }
}

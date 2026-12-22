import { InjectQueue } from '@nestjs/bullmq';
import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import type { Queue } from 'bullmq';
import { PrismaService } from '../prisma/prisma.service.js';
import {
  MAX_RECOVERIES,
  PUBLISH_QUEUE,
  STALE_BUILDING_MS,
  STALE_PENDING_MS,
  STALE_UPLOADED_MS,
} from './publish.constants.js';

@Injectable()
export class PublishCompensationService {
  private readonly logger = new Logger(PublishCompensationService.name);

  constructor(
    private readonly prisma: PrismaService,
    @InjectQueue(PUBLISH_QUEUE) private readonly queue: Queue,
  ) {}

  @Cron(CronExpression.EVERY_MINUTE)
  async compensate() {
    const now = Date.now();
    const requeued = await this.requeueStalePending(
      new Date(now - STALE_PENDING_MS),
    );
    const recovered = await this.recoverStaleBuilding(
      new Date(now - STALE_BUILDING_MS),
    );
    const finalized = await this.finalizeStaleUploaded(
      new Date(now - STALE_UPLOADED_MS),
    );

    if (requeued + recovered + finalized > 0) {
      this.logger.warn(
        `补偿扫描：pending 重入队 ${requeued}，building 恢复 ${recovered}，uploaded 补发布 ${finalized}`,
      );
    }
  }

  private async requeueStalePending(cutoff: Date): Promise<number> {
    const tasks = await this.prisma.publishTask.findMany({
      where: { status: 'pending', updatedAt: { lt: cutoff } },
      select: { id: true, recoveryCount: true },
      take: 100,
    });

    let count = 0;
    for (const task of tasks) {
      try {
        await this.enqueueTask(task.id, task.recoveryCount);
        count++;
      } catch (err) {
        this.logger.error(
          `pending task ${task.id} 重入队失败: ${errorMessage(err)}`,
        );
      }
    }
    return count;
  }

  private async recoverStaleBuilding(cutoff: Date): Promise<number> {
    const tasks = await this.prisma.publishTask.findMany({
      where: { status: 'building', updatedAt: { lt: cutoff } },
      select: { id: true, recoveryCount: true },
      take: 100,
    });

    let count = 0;
    for (const task of tasks) {
      if (task.recoveryCount >= MAX_RECOVERIES) {
        await this.prisma.publishTask.updateMany({
          where: {
            id: task.id,
            status: 'building',
            updatedAt: { lt: cutoff },
          },
          data: {
            status: 'failed',
            error: `补偿：building 超时且恢复次数超过上限（${MAX_RECOVERIES}）`,
          },
        });
        continue;
      }

      const reset = await this.prisma.publishTask.updateMany({
        where: {
          id: task.id,
          status: 'building',
          updatedAt: { lt: cutoff },
        },
        data: {
          status: 'pending',
          recoveryCount: { increment: 1 },
          error: '补偿：building 超时，重置后重新入队',
        },
      });
      if (reset.count !== 1) continue;

      try {
        await this.enqueueTask(task.id, task.recoveryCount + 1);
        count++;
      } catch (err) {
        this.logger.error(
          `building task ${task.id} 重新入队失败: ${errorMessage(err)}`,
        );
      }
    }
    return count;
  }

  private async finalizeStaleUploaded(cutoff: Date): Promise<number> {
    const tasks = await this.prisma.publishTask.findMany({
      where: { status: 'uploaded', updatedAt: { lt: cutoff } },
      select: { id: true, pageId: true, version: true },
      take: 100,
    });

    let count = 0;
    for (const task of tasks) {
      try {
        const finalized = await this.prisma.$transaction(async (tx) => {
          const updated = await tx.publishTask.updateMany({
            where: {
              id: task.id,
              status: 'uploaded',
              updatedAt: { lt: cutoff },
            },
            data: { status: 'published' },
          });
          if (updated.count !== 1) return false;

          await tx.page.update({
            where: { id: task.pageId },
            data: { publishedVersion: task.version, publishedAt: new Date() },
          });
          return true;
        });
        if (finalized) count++;
      } catch (err) {
        this.logger.error(
          `uploaded task ${task.id} 补发布失败: ${errorMessage(err)}`,
        );
      }
    }
    return count;
  }

  private async enqueueTask(taskId: string, recoveryCount: number) {
    await this.queue.add(
      'publish-page',
      { taskId },
      {
        jobId: `${taskId}:recover:${recoveryCount}`,
        attempts: 3,
        backoff: { type: 'exponential', delay: 2000 },
        removeOnComplete: 100,
        removeOnFail: 100,
      },
    );
  }
}

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

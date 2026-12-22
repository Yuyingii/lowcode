import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { PrismaService } from '../prisma/prisma.service.js';
import { STALE_BUILDING_MS } from './publish.constants.js';

@Injectable()
export class PublishCompensationService {
  private readonly logger = new Logger(PublishCompensationService.name);

  constructor(private readonly prisma: PrismaService) {}

  /** 卡在 building 超过阈值的任务：补偿扫描标记为 failed */
  @Cron(CronExpression.EVERY_MINUTE)
  async markStaleTasks() {
    const staleBefore = new Date(Date.now() - STALE_BUILDING_MS);
    const stale = await this.prisma.publishTask.findMany({
      where: { status: 'building', updatedAt: { lt: staleBefore } },
      select: { id: true },
    });
    if (stale.length === 0) return;

    await this.prisma.publishTask.updateMany({
      where: { id: { in: stale.map((t) => t.id) }, status: 'building' },
      data: { status: 'failed', error: '任务超时，已被补偿扫描标记失败' },
    });
    this.logger.warn(`补偿扫描：${stale.length} 个卡住的任务被标记为 failed`);
  }
}

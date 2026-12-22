import { OnWorkerEvent, Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import type { Job } from 'bullmq';
import type { PageSchema } from '@lowcode/runtime';
import { PrismaService } from '../prisma/prisma.service.js';
import { StorageService } from '../storage/storage.service.js';
import { loadRuntimeCss, renderPageHtml } from './html-renderer.js';
import { PUBLISH_QUEUE } from './publish.constants.js';

interface PublishJobData {
  taskId: string;
}

@Processor(PUBLISH_QUEUE)
export class PublishProcessor extends WorkerHost {
  private readonly logger = new Logger(PublishProcessor.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
  ) {
    super();
  }

  async process(job: Job<PublishJobData>) {
    const { taskId } = job.data;
    const task = await this.prisma.publishTask.findUnique({
      where: { id: taskId },
    });
    if (!task) throw new Error(`publish task not found: ${taskId}`);

    if (task.status !== 'pending') {
      this.logger.warn(`skip task ${taskId}: status=${task.status}`);
      return { skipped: true };
    }

    try {
      const started = await this.prisma.publishTask.updateMany({
        where: { id: task.id, status: 'pending' },
        data: { status: 'building', error: null },
      });
      if (started.count !== 1) return { skipped: true };

      const pv = await this.prisma.pageVersion.findUnique({
        where: {
          pageId_version: { pageId: task.pageId, version: task.version },
        },
      });
      if (!pv) {
        throw new Error(
          `page version not found: ${task.pageId}@${task.version}`,
        );
      }

      const page = await this.prisma.page.findUnique({
        where: { id: task.pageId },
        select: { name: true },
      });
      if (!page) throw new Error(`page not found: ${task.pageId}`);

      // SSG：同一个 @lowcode/runtime 渲染器在 Node 里生成 HTML
      const html = renderPageHtml(
        pv.schemaJson as unknown as PageSchema,
        page.name,
      );
      const css = await loadRuntimeCss();

      const { artifactUrl } = await this.storage.putArtifact({
        pageId: task.pageId,
        version: task.version,
        files: [
          { path: 'index.html', content: html },
          { path: 'assets/runtime.css', content: css },
        ],
      });

      const uploaded = await this.prisma.publishTask.updateMany({
        where: { id: task.id, status: 'building' },
        data: { status: 'uploaded', artifactUrl },
      });
      if (uploaded.count !== 1) {
        throw new Error(`publish task ${task.id} state changed before uploaded`);
      }

      await this.prisma.$transaction(async (tx) => {
        const published = await tx.publishTask.updateMany({
          where: { id: task.id, status: 'uploaded' },
          data: { status: 'published' },
        });
        if (published.count !== 1) {
          throw new Error(
            `publish task ${task.id} state changed before published`,
          );
        }
        await tx.page.update({
          where: { id: task.pageId },
          data: { publishedVersion: task.version, publishedAt: new Date() },
        });
      });

      this.logger.log(
        `published ${task.pageId}@${task.version} → ${artifactUrl}`,
      );
      return { artifactUrl };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      const attempts = job.opts.attempts ?? 1;
      const isFinalAttempt = job.attemptsMade + 1 >= attempts;

      if (isFinalAttempt) {
        await this.prisma.publishTask
          .updateMany({
            where: {
              id: task.id,
              status: { in: ['pending', 'building', 'uploaded'] },
            },
            data: { status: 'failed', error: message },
          })
          .catch(() => undefined);
      } else {
        await this.prisma.publishTask
          .updateMany({
            where: { id: task.id, status: 'building' },
            data: { status: 'pending', error: message },
          })
          .catch(() => undefined);
      }
      throw err;
    }
  }

  /** 兜底：重试耗尽后仍确保任务标记为 failed */
  @OnWorkerEvent('failed')
  async onFailed(job: Job<PublishJobData>, error: Error) {
    const attempts = job.opts?.attempts ?? 1;
    if (job.attemptsMade < attempts) return;
    await this.prisma.publishTask
      .updateMany({
        where: {
          id: job.data.taskId,
          status: { in: ['pending', 'building', 'uploaded'] },
        },
        data: { status: 'failed', error: error.message },
      })
      .catch(() => undefined);
  }
}

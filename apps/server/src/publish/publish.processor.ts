import { OnWorkerEvent, Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import type { Job } from 'bullmq';
import { createWriteStream } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { ZipArchive } from 'archiver';
import type { PageSchema } from '@lowcode/runtime';
import { PrismaService } from '../prisma/prisma.service.js';
import { renderPageHtml } from './html-renderer.js';
import { PUBLISH_QUEUE } from './publish.constants.js';

interface PublishJobData {
  taskId: string;
}

@Processor(PUBLISH_QUEUE)
export class PublishProcessor extends WorkerHost {
  private readonly logger = new Logger(PublishProcessor.name);

  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async process(job: Job<PublishJobData>) {
    const { taskId } = job.data;
    const task = await this.prisma.publishTask.findUnique({
      where: { id: taskId },
    });
    if (!task) throw new Error(`publish task not found: ${taskId}`);
    if (task.status === 'published') return { skipped: true };

    await this.prisma.publishTask.update({
      where: { id: task.id },
      data: { status: 'building', error: null },
    });

    const pv = await this.prisma.pageVersion.findUnique({
      where: {
        pageId_version: { pageId: task.pageId, version: task.version },
      },
    });
    if (!pv) {
      throw new Error(`page version not found: ${task.pageId}@${task.version}`);
    }

    // SSG：同一个渲染器在 Node 里跑 → HTML
    const html = renderPageHtml(pv.schemaJson as unknown as PageSchema);

    const outDir = resolve(
      process.cwd(),
      'storage',
      'pages',
      task.pageId,
      String(task.version),
    );
    await mkdir(outDir, { recursive: true });
    await writeFile(join(outDir, 'index.html'), html, 'utf8');
    await writeZip(join(outDir, 'artifact.zip'), { 'index.html': html });

    const artifactUrl = `/artifacts/pages/${task.pageId}/${task.version}/index.html`;

    await this.prisma.publishTask.update({
      where: { id: task.id },
      data: { status: 'uploaded', artifactUrl },
    });

    await this.prisma.publishTask.update({
      where: { id: task.id },
      data: { status: 'published' },
    });

    await this.prisma.page.update({
      where: { id: task.pageId },
      data: { publishedVersion: task.version, publishedAt: new Date() },
    });

    this.logger.log(`published ${task.pageId}@${task.version} → ${artifactUrl}`);
    return { artifactUrl };
  }

  /** 重试耗尽后，把任务标记为 failed */
  @OnWorkerEvent('failed')
  async onFailed(job: Job<PublishJobData>, error: Error) {
    const attempts = job.opts?.attempts ?? 1;
    if (job.attemptsMade < attempts) return;
    await this.prisma.publishTask
      .update({
        where: { id: job.data.taskId },
        data: { status: 'failed', error: error.message },
      })
      .catch(() => undefined);
  }
}

function writeZip(
  filePath: string,
  files: Record<string, string>,
): Promise<void> {
  return new Promise((resolvePromise, reject) => {
    const output = createWriteStream(filePath);
    const archive = new ZipArchive({ zlib: { level: 9 } });
    output.on('close', () => resolvePromise());
    output.on('error', reject);
    archive.on('error', reject);
    archive.pipe(output);
    for (const [name, content] of Object.entries(files)) {
      archive.append(content, { name });
    }
    void archive.finalize();
  });
}

import { Injectable } from '@nestjs/common';
import { ZipArchive } from 'archiver';
import { createWriteStream } from 'node:fs';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import { dirname, join, relative, resolve } from 'node:path';
import {
  ARTIFACT_URL_PREFIX,
  STORAGE_DIR,
} from './storage.config.js';
import {
  ArtifactFile,
  PutArtifactInput,
  PutArtifactResult,
  StorageService,
} from './storage.service.js';

@Injectable()
export class LocalStorageService extends StorageService {
  async putArtifact(input: PutArtifactInput): Promise<PutArtifactResult> {
    const pageDir = join(
      STORAGE_DIR,
      'pages',
      input.pageId,
      String(input.version),
    );
    await rm(pageDir, { recursive: true, force: true });
    await mkdir(pageDir, { recursive: true });

    for (const file of input.files) {
      const target = resolve(pageDir, file.path);
      const rel = relative(pageDir, target);
      if (rel.startsWith('..') || resolve(pageDir, rel) !== target) {
        throw new Error(`invalid artifact path: ${file.path}`);
      }
      await mkdir(dirname(target), { recursive: true });
      await writeFile(target, file.content);
    }

    const zipPath = join(
      STORAGE_DIR,
      'artifacts',
      input.pageId,
      `${input.version}.zip`,
    );
    await mkdir(dirname(zipPath), { recursive: true });
    await writeZip(zipPath, input.files);

    return {
      artifactUrl: `${ARTIFACT_URL_PREFIX}/pages/${input.pageId}/${input.version}/index.html`,
    };
  }
}

function writeZip(filePath: string, files: ArtifactFile[]): Promise<void> {
  return new Promise((resolvePromise, reject) => {
    const output = createWriteStream(filePath);
    const archive = new ZipArchive({ zlib: { level: 9 } });
    output.on('close', () => resolvePromise());
    output.on('error', reject);
    archive.on('error', reject);
    archive.pipe(output);
    for (const file of files) {
      archive.append(file.content, { name: file.path });
    }
    void archive.finalize();
  });
}

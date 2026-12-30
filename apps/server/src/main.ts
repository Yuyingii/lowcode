import 'dotenv/config';
import { Logger, ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module.js';
import {
  ARTIFACT_URL_PREFIX,
  STORAGE_DIR,
} from './storage/storage.config.js';
import { hasWebDist, WEB_DIST_DIR } from './web-static.config.js';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  app.setGlobalPrefix('api');
  app.useGlobalPipes(
    new ValidationPipe({ whitelist: true, transform: true }),
  );
  // 发布产物（index.html / assets/runtime.css）静态访问
  app.useStaticAssets(STORAGE_DIR, { prefix: ARTIFACT_URL_PREFIX });
  // 本地生产模式：Nest 同源托管前端构建产物（/、/assets/*）
  if (hasWebDist()) {
    app.useStaticAssets(WEB_DIST_DIR, { index: 'index.html' });
    Logger.log(`Serving web dist: ${WEB_DIST_DIR}`, 'Bootstrap');
  } else {
    Logger.warn(
      `Web dist not found: ${WEB_DIST_DIR}（先执行 pnpm --filter web build）`,
      'Bootstrap',
    );
  }
  await app.listen(process.env.PORT ?? 3000);
}
await bootstrap();

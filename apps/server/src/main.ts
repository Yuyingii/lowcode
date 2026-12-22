import 'dotenv/config';
import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module.js';
import {
  ARTIFACT_URL_PREFIX,
  STORAGE_DIR,
} from './storage/storage.config.js';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  app.setGlobalPrefix('api');
  app.useGlobalPipes(
    new ValidationPipe({ whitelist: true, transform: true }),
  );
  // 发布产物（index.html / assets/runtime.css）静态访问
  app.useStaticAssets(STORAGE_DIR, { prefix: ARTIFACT_URL_PREFIX });
  await app.listen(process.env.PORT ?? 3000);
}
await bootstrap();

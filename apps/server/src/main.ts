import 'dotenv/config';
import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { join } from 'node:path';
import { AppModule } from './app.module.js';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  app.setGlobalPrefix('api');
  app.useGlobalPipes(
    new ValidationPipe({ whitelist: true, transform: true }),
  );
  // 发布产物（index.html / artifact.zip）静态访问
  app.useStaticAssets(join(process.cwd(), 'storage'), { prefix: '/artifacts' });
  await app.listen(process.env.PORT ?? 3000);
}
await bootstrap();

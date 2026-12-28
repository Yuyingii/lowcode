import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { ScheduleModule } from '@nestjs/schedule';
import { AiModule } from './ai/ai.module.js';
import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';
import { MaterialsModule } from './materials/materials.module.js';
import { PagesModule } from './pages/pages.module.js';
import { PrismaModule } from './prisma/prisma.module.js';
import { PublishModule } from './publish/publish.module.js';

@Module({
  imports: [
    BullModule.forRoot({
      connection: {
        url: process.env.REDIS_URL ?? 'redis://127.0.0.1:6379',
      },
    }),
    ScheduleModule.forRoot(),
    PrismaModule,
    MaterialsModule,
    PagesModule,
    PublishModule,
    AiModule,
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}

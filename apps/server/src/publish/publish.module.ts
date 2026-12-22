import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { PagesModule } from '../pages/pages.module.js';
import { RedisModule } from '../redis/redis.module.js';
import { StorageModule } from '../storage/storage.module.js';
import { PUBLISH_QUEUE } from './publish.constants.js';
import { PublishCompensationService } from './publish-compensation.service.js';
import { PublishController } from './publish.controller.js';
import { PublishProcessor } from './publish.processor.js';
import { PublishService } from './publish.service.js';

@Module({
  imports: [
    PagesModule,
    RedisModule,
    StorageModule,
    BullModule.registerQueue({ name: PUBLISH_QUEUE }),
  ],
  controllers: [PublishController],
  providers: [PublishService, PublishProcessor, PublishCompensationService],
})
export class PublishModule {}

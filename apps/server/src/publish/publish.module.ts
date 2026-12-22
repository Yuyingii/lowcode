import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { PUBLISH_QUEUE } from './publish.constants.js';
import { PublishCompensationService } from './publish-compensation.service.js';
import { PublishController } from './publish.controller.js';
import { PublishProcessor } from './publish.processor.js';
import { PublishService } from './publish.service.js';

@Module({
  imports: [BullModule.registerQueue({ name: PUBLISH_QUEUE })],
  controllers: [PublishController],
  providers: [PublishService, PublishProcessor, PublishCompensationService],
})
export class PublishModule {}

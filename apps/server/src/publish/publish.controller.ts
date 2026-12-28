import { Body, Controller, HttpCode, Post } from '@nestjs/common';
import { PublishService } from './publish.service.js';
import {
  PublishPageDto,
  PublishTaskIdDto,
  RollbackPageDto,
} from './dto/publish.dto.js';

@Controller()
export class PublishController {
  constructor(private readonly publish: PublishService) {}

  @Post('page/publish')
  @HttpCode(200)
  start(@Body() dto: PublishPageDto) {
    return this.publish.startPublish(dto.id);
  }

  @Post('page/rollback')
  @HttpCode(200)
  rollback(@Body() dto: RollbackPageDto) {
    return this.publish.rollback(dto.id, dto.version);
  }

  @Post('page/getPublished')
  @HttpCode(200)
  published(@Body() dto: PublishPageDto) {
    return this.publish.getPublished(dto.id);
  }

  @Post('page/listPublishTasks')
  @HttpCode(200)
  tasks(@Body() dto: PublishPageDto) {
    return this.publish.listTasks(dto.id);
  }

  @Post('publish/getTask')
  @HttpCode(200)
  task(@Body() dto: PublishTaskIdDto) {
    return this.publish.getTask(dto.id);
  }
}

import { Controller, Get, Param, ParseIntPipe, Post } from '@nestjs/common';
import { PublishService } from './publish.service.js';

@Controller()
export class PublishController {
  constructor(private readonly publish: PublishService) {}

  @Post('pages/:id/publish')
  start(@Param('id') pageId: string) {
    return this.publish.startPublish(pageId);
  }

  @Post('pages/:id/rollback/:version')
  rollback(
    @Param('id') pageId: string,
    @Param('version', ParseIntPipe) version: number,
  ) {
    return this.publish.rollback(pageId, version);
  }

  @Get('pages/:id/published')
  published(@Param('id') pageId: string) {
    return this.publish.getPublished(pageId);
  }

  @Get('pages/:id/publish-tasks')
  tasks(@Param('id') pageId: string) {
    return this.publish.listTasks(pageId);
  }

  @Get('publish-tasks/:id')
  task(@Param('id') id: string) {
    return this.publish.getTask(id);
  }
}

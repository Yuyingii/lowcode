import { Module } from '@nestjs/common';
import { PagesModule } from '../pages/pages.module.js';
import { AiController } from './ai.controller.js';
import { AiService } from './ai.service.js';

@Module({
  imports: [PagesModule],
  controllers: [AiController],
  providers: [AiService],
})
export class AiModule {}

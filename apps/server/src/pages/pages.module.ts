import { Module } from '@nestjs/common';
import { PagesController } from './pages.controller.js';
import { PagesService } from './pages.service.js';
import { SchemaValidationService } from './schema-validation.service.js';

@Module({
  controllers: [PagesController],
  providers: [PagesService, SchemaValidationService],
  exports: [SchemaValidationService],
})
export class PagesModule {}

import { Body, Controller, HttpCode, Post } from '@nestjs/common';
import { AiService } from './ai.service.js';
import { GenerateSchemaDto } from './dto/generate-schema.dto.js';

@Controller('ai')
export class AiController {
  constructor(private readonly ai: AiService) {}

  @Post('generateSchema')
  @HttpCode(200)
  generate(@Body() dto: GenerateSchemaDto) {
    return this.ai.generateSchema(dto.prompt);
  }
}

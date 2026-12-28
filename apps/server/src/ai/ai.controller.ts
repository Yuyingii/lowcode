import { Body, Controller, Post } from '@nestjs/common';
import { AiService } from './ai.service.js';
import { GenerateSchemaDto } from './dto/generate-schema.dto.js';

@Controller('ai')
export class AiController {
  constructor(private readonly ai: AiService) {}

  @Post('generate-schema')
  generate(@Body() dto: GenerateSchemaDto) {
    return this.ai.generateSchema(dto.prompt);
  }
}

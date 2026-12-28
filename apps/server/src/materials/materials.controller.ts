import { Body, Controller, HttpCode, Post } from '@nestjs/common';
import { CreateMaterialDto, MaterialCodeDto } from './dto/create-material.dto.js';
import { MaterialsService } from './materials.service.js';

@Controller('material')
export class MaterialsController {
  constructor(private readonly materials: MaterialsService) {}

  @Post('register')
  @HttpCode(200)
  register(@Body() dto: CreateMaterialDto) {
    return this.materials.register(dto);
  }

  @Post('list')
  @HttpCode(200)
  list() {
    return this.materials.list();
  }

  @Post('detail')
  @HttpCode(200)
  findOne(@Body() dto: MaterialCodeDto) {
    return this.materials.findOne(dto.code);
  }
}

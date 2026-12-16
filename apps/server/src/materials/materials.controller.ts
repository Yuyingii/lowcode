import { Body, Controller, Get, Param, Post } from '@nestjs/common';
import { CreateMaterialDto } from './dto/create-material.dto.js';
import { MaterialsService } from './materials.service.js';

@Controller('materials')
export class MaterialsController {
  constructor(private readonly materials: MaterialsService) {}

  @Get()
  list() {
    return this.materials.list();
  }

  @Get(':code')
  findOne(@Param('code') code: string) {
    return this.materials.findOne(code);
  }

  @Post()
  register(@Body() dto: CreateMaterialDto) {
    return this.materials.register(dto);
  }
}

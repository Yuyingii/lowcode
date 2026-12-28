import { Body, Controller, HttpCode, Post } from '@nestjs/common';
import {
  CreatePageDto,
  PageIdDto,
  UpdatePageRpcDto,
} from './dto/create-page.dto.js';
import { PagesService } from './pages.service.js';

@Controller('page')
export class PagesController {
  constructor(private readonly pages: PagesService) {}

  @Post('create')
  @HttpCode(200)
  create(@Body() dto: CreatePageDto) {
    return this.pages.create(dto);
  }

  @Post('list')
  @HttpCode(200)
  list() {
    return this.pages.list();
  }

  @Post('detail')
  @HttpCode(200)
  findOne(@Body() dto: PageIdDto) {
    return this.pages.findOne(dto.id);
  }

  @Post('update')
  @HttpCode(200)
  update(@Body() dto: UpdatePageRpcDto) {
    return this.pages.update(dto.id, dto);
  }
}

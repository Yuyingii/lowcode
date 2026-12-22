import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { CreatePageDto, UpdatePageDto } from './dto/create-page.dto.js';
import { SchemaValidationService } from './schema-validation.service.js';

@Injectable()
export class PagesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly schemaValidation: SchemaValidationService,
  ) {}

  list() {
    return this.prisma.page.findMany({ orderBy: { updatedAt: 'desc' } });
  }

  async findOne(id: string) {
    const page = await this.prisma.page.findUnique({
      where: { id },
      include: { versions: { orderBy: { version: 'desc' } } },
    });
    if (!page) throw new NotFoundException(`page ${id} not found`);
    return page;
  }

  async create(dto: CreatePageDto) {
    await this.schemaValidation.validate(dto.schema);
    return this.prisma.page.create({
      data: { name: dto.name, schemaJson: dto.schema as object },
    });
  }

  async update(id: string, dto: UpdatePageDto) {
    const existing = await this.prisma.page.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException(`page ${id} not found`);
    if (dto.schema !== undefined) {
      await this.schemaValidation.validate(dto.schema);
    }
    return this.prisma.page.update({
      where: { id },
      data: {
        name: dto.name ?? existing.name,
        schemaJson: (dto.schema ?? existing.schemaJson) as object,
      },
    });
  }
}

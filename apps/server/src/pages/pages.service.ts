import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { CreatePageDto, UpdatePageDto } from './dto/create-page.dto.js';
import {
  collectUsedComponents,
  PageSchema,
  SchemaError,
  validateSchemaStructure,
} from './schema-validator.js';

@Injectable()
export class PagesService {
  constructor(private readonly prisma: PrismaService) {}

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
    await this.validateSchema(dto.schema);
    return this.prisma.page.create({
      data: { name: dto.name, schemaJson: dto.schema as object },
    });
  }

  async update(id: string, dto: UpdatePageDto) {
    const existing = await this.prisma.page.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException(`page ${id} not found`);
    if (dto.schema !== undefined) await this.validateSchema(dto.schema);
    return this.prisma.page.update({
      where: { id },
      data: {
        name: dto.name ?? existing.name,
        schemaJson: (dto.schema ?? existing.schemaJson) as object,
      },
    });
  }

  /**
   * schema 校验：
   * 1) 结构：componentsTree 非空、节点 id / componentName 必填、props/children 类型
   * 2) 引用：树里用到的组件必须在 componentsMap 里声明
   * 3) 存在：componentsMap 里的组件及版本必须已经注册
   */
  private async validateSchema(schema: Record<string, unknown>) {
    const structural = validateSchemaStructure(schema);
    if (structural.length > 0) {
      throw new BadRequestException({
        message: 'schema 校验失败',
        errors: structural,
      });
    }

    const s = schema as PageSchema;
    const map = new Map(
      (s.componentsMap ?? []).map((c) => [c.componentName, c]),
    );
    const errors: SchemaError[] = [];

    for (const used of collectUsedComponents(s)) {
      if (!map.has(used.name)) {
        errors.push({
          path: used.path,
          message: `组件 "${used.name}" 未在 componentsMap 中声明`,
        });
      }
    }

    for (const c of s.componentsMap ?? []) {
      if (!c.version || c.version === 'latest') {
        const material = await this.prisma.material.findUnique({
          where: { code: c.componentName },
        });
        if (!material) {
          errors.push({
            path: `componentsMap.${c.componentName}`,
            message: `物料 "${c.componentName}" 未注册`,
          });
        }
        continue;
      }

      const material = await this.prisma.material.findUnique({
        where: { code: c.componentName },
        include: { versions: { where: { version: c.version } } },
      });
      if (!material) {
        errors.push({
          path: `componentsMap.${c.componentName}`,
          message: `物料 "${c.componentName}" 未注册`,
        });
      } else if (material.versions.length === 0) {
        errors.push({
          path: `componentsMap.${c.componentName}`,
          message: `物料 "${c.componentName}" 版本 ${c.version} 不存在`,
        });
      }
    }

    if (errors.length > 0) {
      throw new BadRequestException({ message: 'schema 校验失败', errors });
    }
  }
}

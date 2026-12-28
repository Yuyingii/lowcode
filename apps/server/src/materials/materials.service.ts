import { HttpStatus, Injectable } from '@nestjs/common';
import { RpcErrorCode, RpcException } from '../common/rpc/index.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { CreateMaterialDto } from './dto/create-material.dto.js';

@Injectable()
export class MaterialsService {
  constructor(private readonly prisma: PrismaService) {}

  list() {
    return this.prisma.material.findMany({
      orderBy: { updatedAt: 'desc' },
      include: { versions: { orderBy: { createdAt: 'desc' } } },
    });
  }

  async findOne(code: string) {
    const material = await this.prisma.material.findUnique({
      where: { code },
      include: { versions: { orderBy: { createdAt: 'desc' } } },
    });
    if (!material) {
      throw new RpcException(
        RpcErrorCode.MATERIAL_NOT_FOUND,
        `material ${code} not found`,
        HttpStatus.NOT_FOUND,
      );
    }
    return material;
  }

  /**
   * 注册物料版本：
   * - 首次注册 -> 创建 material + 第一个版本
   * - 再次注册同一 code 的新 version -> 追加版本
   * - 同一 code+version 重复注册 -> 幂等返回，不重复创建
   */
  async register(dto: CreateMaterialDto) {
    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.material.findUnique({
        where: { code: dto.code },
      });

      const material =
        existing ??
        (await tx.material.create({
          data: {
            code: dto.code,
            name: dto.name,
            latestVersion: dto.version,
          },
        }));

      const version = await tx.materialVersion.upsert({
        where: {
          materialId_version: { materialId: material.id, version: dto.version },
        },
        create: {
          materialId: material.id,
          version: dto.version,
          metaJson: dto.meta as object,
        },
        update: {},
      });

      const updated = await tx.material.update({
        where: { id: material.id },
        data: { name: dto.name, latestVersion: dto.version },
      });

      return { material: updated, version };
    });
  }
}

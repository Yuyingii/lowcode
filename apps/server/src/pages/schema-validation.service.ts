import { HttpStatus, Injectable } from '@nestjs/common';
import { RpcErrorCode, RpcException } from '../common/rpc/index.js';
import { PrismaService } from '../prisma/prisma.service.js';
import {
  collectUsedComponents,
  PageSchema,
  SchemaError,
  validateSchemaStructure,
} from './schema-validator.js';

@Injectable()
export class SchemaValidationService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * schema 校验：
   * 1) 结构：componentsTree 非空、节点 id / componentName 必填、props/children 类型
   * 2) 引用：树里用到的组件必须在 componentsMap 里声明
   * 3) 存在：componentsMap 里的组件及版本必须已经注册
   *
   * 返回错误列表（不抛异常）——AI 生成的重试循环需要它
   */
  async getErrors(schema: Record<string, unknown>): Promise<SchemaError[]> {
    const structural = validateSchemaStructure(schema);
    if (structural.length > 0) return structural;

    const s = schema as unknown as PageSchema;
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

    return errors;
  }

  async validate(schema: Record<string, unknown>): Promise<void> {
    const errors = await this.getErrors(schema);
    if (errors.length > 0) {
      throw new RpcException(
        RpcErrorCode.SCHEMA_INVALID,
        'schema 校验失败',
        HttpStatus.BAD_REQUEST,
        { errors },
      );
    }
  }
}

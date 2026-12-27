import 'dotenv/config';
import { MaterialsService } from './materials/materials.service.js';
import { PrismaService } from './prisma/prisma.service.js';

/**
 * 演示物料（幂等）：
 * - Container / Text 供编辑器组件面板与拖拽使用
 * - Button 追加 1.1.0（带 type 枚举）；已有页面仍锁定 1.0.0
 */
const DEMO_MATERIALS = [
  {
    code: 'Container',
    name: '容器',
    version: '1.0.0',
    meta: {
      description: '容器组件，可嵌套子节点',
      container: true,
      props: [],
    },
  },
  {
    code: 'Text',
    name: '文本',
    version: '1.0.0',
    meta: {
      description: '文本组件',
      props: [
        { name: 'text', title: '文本', type: 'string', default: '文本内容' },
      ],
    },
  },
  {
    code: 'Button',
    name: '按钮',
    version: '1.1.0',
    meta: {
      description: '按钮组件',
      props: [
        { name: 'text', title: '文案', type: 'string', default: '按钮' },
        {
          name: 'type',
          title: '类型',
          type: 'enum',
          options: ['default', 'primary'],
          default: 'default',
        },
      ],
    },
  },
];

async function main() {
  const prisma = new PrismaService();
  const materials = new MaterialsService(prisma);
  try {
    for (const dto of DEMO_MATERIALS) {
      const result = await materials.register(dto);
      console.log(
        `seed: ${result.material.code}@${dto.version} (latest=${result.material.latestVersion})`,
      );
    }
  } finally {
    await prisma.$disconnect();
  }
}

await main();

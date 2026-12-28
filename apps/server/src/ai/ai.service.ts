import { HttpStatus, Injectable } from '@nestjs/common';
import { RpcErrorCode, RpcException } from '../common/rpc/index.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { SchemaValidationService } from '../pages/schema-validation.service.js';
import { buildSystemPrompt, type MaterialCatalogItem } from './ai.prompt.js';
import { chatCompletion, extractJson, type ChatMessage } from './llm-client.js';

const MAX_ATTEMPTS = 3;

@Injectable()
export class AiService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly schemaValidation: SchemaValidationService,
  ) {}

  private async buildCatalog(): Promise<MaterialCatalogItem[]> {
    const materials = await this.prisma.material.findMany({
      include: { versions: true },
    });
    return materials.map((m) => {
      const latest =
        m.versions.find((v) => v.version === m.latestVersion) ??
        m.versions[0];
      return {
        code: m.code,
        name: m.name,
        version: latest?.version ?? null,
        meta: latest?.metaJson ?? null,
      };
    });
  }

  /**
   * 自然语言 → schema（受控生成）：
   *   物料清单（meta = AI README）→ LLM → JSON → 代码层校验
   *   → 不通过就把错误喂回模型重试（最多 3 次）→ 返回草稿
   */
  async generateSchema(prompt: string) {
    if (!process.env.LLM_API_KEY) {
      throw new RpcException(
        RpcErrorCode.LLM_NOT_CONFIGURED,
        '未配置 LLM_API_KEY（在 apps/server/.env 设置）',
        HttpStatus.SERVICE_UNAVAILABLE,
      );
    }

    const catalog = await this.buildCatalog();
    const messages: ChatMessage[] = [
      { role: 'system', content: buildSystemPrompt(catalog) },
      { role: 'user', content: `需求：${prompt}` },
    ];

    let lastErrors: string[] = [];
    let attempts = 0;

    for (let i = 1; i <= MAX_ATTEMPTS; i++) {
      attempts = i;
      let text: string;
      try {
        text = await chatCompletion(messages);
      } catch (e) {
        lastErrors = [(e as Error).message];
        break;
      }

      const json = extractJson(text);
      if (!json || typeof json !== 'object' || Array.isArray(json)) {
        lastErrors = ['模型返回的不是合法 JSON 对象'];
        messages.push(
          { role: 'assistant', content: text },
          {
            role: 'user',
            content: '请只输出一个合法的 JSON 对象，不要任何其他内容。',
          },
        );
        continue;
      }

      const errors = await this.schemaValidation.getErrors(
        json as Record<string, unknown>,
      );
      if (errors.length === 0) {
        return { ok: true, schema: json, attempts, errors: [] };
      }

      lastErrors = errors.map((e) => `${e.path || 'schema'}: ${e.message}`);
      messages.push(
        { role: 'assistant', content: text },
        {
          role: 'user',
          content: `上面的 schema 校验不通过：\n${lastErrors.join('\n')}\n请修正这些错误后，重新输出完整的 JSON。`,
        },
      );
    }

    return { ok: false, schema: null, attempts, errors: lastErrors };
  }
}

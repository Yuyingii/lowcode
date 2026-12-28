export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

/** 调 OpenAI 兼容接口（DeepSeek / 通义千问 / OpenAI 都行） */
export async function chatCompletion(messages: ChatMessage[]): Promise<string> {
  const baseUrl = (process.env.LLM_BASE_URL ?? 'https://api.deepseek.com').replace(
    /\/+$/,
    '',
  );
  const apiKey = process.env.LLM_API_KEY;
  const model = process.env.LLM_MODEL ?? 'deepseek-chat';
  if (!apiKey) throw new Error('LLM_API_KEY 未配置');

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 60_000);
  try {
    const res = await fetch(`${baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        messages,
        temperature: 0.2,
        stream: false,
      }),
      signal: controller.signal,
    });

    if (!res.ok) {
      const text = await res.text().catch(() => '');
      throw new Error(
        `LLM 请求失败 ${res.status}: ${text.slice(0, 300)}`,
      );
    }

    const data = (await res.json()) as {
      choices?: { message?: { content?: string } }[];
    };
    return data.choices?.[0]?.message?.content ?? '';
  } finally {
    clearTimeout(timer);
  }
}

/** 从模型输出里抠出 JSON（兼容 markdown 代码块 / 前后废话） */
export function extractJson(text: string): unknown | null {
  if (!text) return null;
  let t = text.trim();
  if (t.startsWith('```')) {
    t = t.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
  }
  try {
    return JSON.parse(t);
  } catch {
    const start = t.indexOf('{');
    const end = t.lastIndexOf('}');
    if (start >= 0 && end > start) {
      try {
        return JSON.parse(t.slice(start, end + 1));
      } catch {
        return null;
      }
    }
    return null;
  }
}

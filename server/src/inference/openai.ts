/**
 * OpenAI-compatible Chat Completions with tool calling.
 * Works with: OpenAI, Azure OpenAI (set INFERENCE_BASE_URL to the deployment URL), vLLM, Ollama (/v1),
 * LiteLLM, OpenRouter, LM Studio, TGI, and most university/enterprise AI gateways.
 */
import type { ChatRequest, ChatResult, InferenceAdapter } from './types.ts';
import { InferenceError } from './types.ts';

export interface OpenAIOptions {
  baseUrl: string;
  apiKey: string;
  model: string;
  maxTokens: number;
  extraHeaders: Record<string, string>;
}

export function openaiAdapter(o: OpenAIOptions): InferenceAdapter {
  return {
    async chat(req: ChatRequest, signal?: AbortSignal): Promise<ChatResult> {
      const messages: unknown[] = [{ role: 'system', content: req.system }];
      for (const m of req.messages) {
        if (m.role === 'user') messages.push({ role: 'user', content: m.text });
        else if (m.role === 'assistant') {
          messages.push({
            role: 'assistant',
            content: m.text || null,
            ...(m.toolCalls?.length
              ? {
                  tool_calls: m.toolCalls.map((c) => ({
                    id: c.id, type: 'function', function: { name: c.name, arguments: JSON.stringify(c.arguments) },
                  })),
                }
              : {}),
          });
        } else messages.push({ role: 'tool', tool_call_id: m.toolCallId, content: m.text });
      }
      const body = {
        model: o.model,
        max_tokens: o.maxTokens,
        messages,
        ...(req.tools.length
          ? { tools: req.tools.map((t) => ({ type: 'function', function: { name: t.name, description: t.description, parameters: t.parameters } })) }
          : {}),
      };
      const res = await fetch(`${o.baseUrl}/chat/completions`, {
        method: 'POST',
        signal,
        headers: {
          'content-type': 'application/json',
          ...(o.apiKey ? { authorization: `Bearer ${o.apiKey}`, 'api-key': o.apiKey } : {}),
          ...o.extraHeaders,
        },
        body: JSON.stringify(body),
      });
      if (!res.ok) throw new InferenceError(res.status, `Inference gateway returned ${res.status}: ${(await res.text()).slice(0, 500)}`);
      const json = (await res.json()) as {
        choices: { message: { content?: string | null; tool_calls?: { id: string; function: { name: string; arguments: string } }[] } }[];
      };
      const msg = json.choices?.[0]?.message;
      if (!msg) throw new InferenceError(502, 'Inference gateway returned no choices');
      return {
        text: msg.content ?? '',
        toolCalls: (msg.tool_calls ?? []).map((c, i) => ({
          id: c.id || `call_${Date.now()}_${i}`,
          name: c.function.name,
          arguments: safeJson(c.function.arguments),
        })),
      };
    },
  };
}

function safeJson(s: string): Record<string, unknown> {
  try {
    const v = JSON.parse(s || '{}');
    return v && typeof v === 'object' ? v : { value: v };
  } catch {
    return { _unparsed: s };
  }
}

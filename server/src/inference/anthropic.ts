/**
 * Anthropic Messages API with tool use. Also works with gateways that expose a Messages-compatible
 * endpoint (Amazon Bedrock/Vertex proxies, LiteLLM's /v1/messages, many campus gateways).
 * INFERENCE_BASE_URL is the part before /v1/messages, e.g. https://api.anthropic.com
 */
import type { ChatMessage, ChatRequest, ChatResult, InferenceAdapter } from './types.ts';
import { InferenceError } from './types.ts';
import type { OpenAIOptions } from './openai.ts';

type Block =
  | { type: 'text'; text: string }
  | { type: 'tool_use'; id: string; name: string; input: Record<string, unknown> }
  | { type: 'tool_result'; tool_use_id: string; content: string };

export function anthropicAdapter(o: OpenAIOptions): InferenceAdapter {
  const base = o.baseUrl.replace(/\/v1$/, '');
  return {
    async chat(req: ChatRequest, signal?: AbortSignal): Promise<ChatResult> {
      const res = await fetch(`${base}/v1/messages`, {
        method: 'POST',
        signal,
        headers: {
          'content-type': 'application/json',
          'anthropic-version': '2023-06-01',
          ...(o.apiKey ? { 'x-api-key': o.apiKey, authorization: `Bearer ${o.apiKey}` } : {}),
          ...o.extraHeaders,
        },
        body: JSON.stringify({
          model: o.model,
          max_tokens: o.maxTokens,
          system: req.system,
          messages: toAnthropic(req.messages),
          ...(req.tools.length
            ? { tools: req.tools.map((t) => ({ name: t.name, description: t.description, input_schema: t.parameters })) }
            : {}),
        }),
      });
      if (!res.ok) throw new InferenceError(res.status, `Inference gateway returned ${res.status}: ${(await res.text()).slice(0, 500)}`);
      const json = (await res.json()) as { content: Block[] };
      const text = json.content.filter((b): b is Extract<Block, { type: 'text' }> => b.type === 'text').map((b) => b.text).join('\n');
      const toolCalls = json.content
        .filter((b): b is Extract<Block, { type: 'tool_use' }> => b.type === 'tool_use')
        .map((b) => ({ id: b.id, name: b.name, arguments: b.input ?? {} }));
      return { text, toolCalls };
    },
  };
}

/** Anthropic needs strictly alternating user/assistant turns; tool results ride in a user turn. */
export function toAnthropic(messages: ChatMessage[]) {
  const out: { role: 'user' | 'assistant'; content: Block[] }[] = [];
  const push = (role: 'user' | 'assistant', blocks: Block[]) => {
    if (!blocks.length) return;
    const last = out.at(-1);
    if (last && last.role === role) last.content.push(...blocks);
    else out.push({ role, content: blocks });
  };
  for (const m of messages) {
    if (m.role === 'user') push('user', [{ type: 'text', text: m.text || '(empty)' }]);
    else if (m.role === 'assistant') {
      const blocks: Block[] = [];
      if (m.text) blocks.push({ type: 'text', text: m.text });
      for (const c of m.toolCalls ?? []) blocks.push({ type: 'tool_use', id: c.id, name: c.name, input: c.arguments });
      push('assistant', blocks.length ? blocks : [{ type: 'text', text: '(no reply)' }]);
    } else push('user', [{ type: 'tool_result', tool_use_id: m.toolCallId!, content: m.text }]);
  }
  return out;
}

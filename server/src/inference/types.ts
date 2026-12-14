/** Provider-neutral chat types. Adapters translate these to each API's wire format. */
import type { ToolCall } from '@open-proactive-agent/protocol';

export interface ChatMessage {
  role: 'user' | 'assistant' | 'tool';
  text: string;
  toolCalls?: ToolCall[];
  toolCallId?: string;
  toolName?: string;
}

export interface ToolSpec {
  name: string;
  description: string;
  /** JSON Schema for the arguments object. */
  parameters: Record<string, unknown>;
}

export interface ChatRequest {
  system: string;
  messages: ChatMessage[];
  tools: ToolSpec[];
}

export interface ChatResult {
  text: string;
  toolCalls: ToolCall[];
}

export interface InferenceAdapter {
  chat(req: ChatRequest, signal?: AbortSignal): Promise<ChatResult>;
}

export class InferenceError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

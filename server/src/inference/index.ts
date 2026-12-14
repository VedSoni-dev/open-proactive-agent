import { config } from '../config.ts';
import { anthropicAdapter } from './anthropic.ts';
import { openaiAdapter } from './openai.ts';
import type { InferenceAdapter } from './types.ts';

export function createInference(): InferenceAdapter {
  const o = { ...config.inference };
  return o.provider === 'anthropic' ? anthropicAdapter(o) : openaiAdapter(o);
}

let current: InferenceAdapter = createInference();
export const getInference = () => current;
/** Tests and custom deployments can swap the model client (e.g. to add retries or routing). */
export const setInference = (a: InferenceAdapter) => { current = a; };

export type { InferenceAdapter, ChatMessage, ChatRequest, ChatResult, ToolSpec } from './types.ts';

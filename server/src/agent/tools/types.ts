import type { ToolSpec } from '../../inference/index.ts';

export interface ToolContext {
  userId: string;
  runId: string;
  threadId: string;
  signal?: AbortSignal;
  /** Report what the agent is doing right now; shows up live in the app. */
  activity(text: string): void;
}

export interface Tool {
  spec: ToolSpec;
  /**
   * Return a one-line human summary if this call needs the user's approval first
   * (e.g. "Send email to dean@tamu.edu"), or null to run it straight away.
   */
  needsApproval?(args: Record<string, unknown>): string | null;
  run(args: Record<string, unknown>, ctx: ToolContext): Promise<string>;
}

export const str = (v: unknown, name: string): string => {
  if (typeof v !== 'string' || !v.trim()) throw new Error(`Argument "${name}" must be a non-empty string`);
  return v;
};

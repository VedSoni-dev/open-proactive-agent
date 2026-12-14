/** In-process pub/sub for live updates (SSE). One server process; put Redis here if you run several. */
import type { ServerEvent } from '@open-proactive-agent/protocol';

type Listener = (e: ServerEvent) => void;
const listeners = new Map<string, Set<Listener>>();

export function subscribe(userId: string, fn: Listener): () => void {
  let set = listeners.get(userId);
  if (!set) listeners.set(userId, (set = new Set()));
  set.add(fn);
  return () => { set!.delete(fn); if (!set!.size) listeners.delete(userId); };
}

export function publish(userId: string, e: ServerEvent) {
  for (const fn of listeners.get(userId) ?? []) {
    try { fn(e); } catch { /* a broken listener must not stop the others */ }
  }
}

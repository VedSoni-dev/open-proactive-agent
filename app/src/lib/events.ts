import type { ServerEvent } from '@open-proactive-agent/protocol';
import { fetch as streamingFetch } from 'expo/fetch';
import { useEffect, useRef } from 'react';
import { AppState } from 'react-native';
import { useSession } from './session';

type Listener = (e: ServerEvent | { type: 'tick' }) => void;
const listeners = new Set<Listener>();

/**
 * Subscribe to live server events. Screens use this to refresh when something changes.
 * A `tick` event is sent instead when we fall back to polling (every 5 s): treat it as "refetch".
 */
export function useServerEvents(listener: Listener) {
  const ref = useRef(listener);
  ref.current = listener;
  useEffect(() => {
    const l: Listener = (e) => ref.current(e);
    listeners.add(l);
    return () => {
      listeners.delete(l);
    };
  }, []);
}

function emit(e: ServerEvent | { type: 'tick' }) {
  listeners.forEach((l) => l(e));
}

/**
 * Mounted once in the signed-in layout. Reads `GET /api/events` as Server-Sent Events over a streaming
 * fetch (expo/fetch streams on iOS, Android and web). If streaming fails, polls instead.
 * Stops while the app is in the background; the server sends push notifications then.
 */
export function useEventStream() {
  const { deployment, session } = useSession();

  useEffect(() => {
    if (!deployment || !session) return;
    const base = deployment.discovery.apiBase;
    let stopped = false;
    let controller: AbortController | null = null;
    let pollTimer: ReturnType<typeof setInterval> | null = null;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;
    let failures = 0;

    const startPolling = () => {
      if (pollTimer) return;
      pollTimer = setInterval(() => emit({ type: 'tick' }), 5000);
    };
    const stopPolling = () => {
      if (pollTimer) clearInterval(pollTimer);
      pollTimer = null;
    };

    const connect = async () => {
      if (stopped) return;
      controller = new AbortController();
      try {
        const res = await streamingFetch(`${base}/api/events?token=${encodeURIComponent(session.token)}`, {
          headers: { Accept: 'text/event-stream', Authorization: `Bearer ${session.token}` },
          signal: controller.signal,
        });
        if (!res.ok || !res.body) throw new Error(`events ${res.status}`);
        failures = 0;
        stopPolling();
        emit({ type: 'tick' }); // catch up on anything missed while disconnected
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buf = '';
        while (!stopped) {
          const { value, done } = await reader.read();
          if (done) break;
          buf += decoder.decode(value, { stream: true });
          let idx: number;
          while ((idx = buf.indexOf('\n\n')) >= 0) {
            const chunk = buf.slice(0, idx);
            buf = buf.slice(idx + 2);
            const data = chunk
              .split('\n')
              .filter((l) => l.startsWith('data:'))
              .map((l) => l.slice(5).trimStart())
              .join('\n');
            if (!data) continue;
            try {
              emit(JSON.parse(data) as ServerEvent);
            } catch {
              /* ignore malformed event */
            }
          }
        }
      } catch {
        failures += 1;
        startPolling();
      }
      if (!stopped) retryTimer = setTimeout(connect, Math.min(30000, 1000 * 2 ** Math.min(failures, 5)));
    };

    const stop = () => {
      stopped = true;
      controller?.abort();
      stopPolling();
      if (retryTimer) clearTimeout(retryTimer);
    };

    connect();
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active' && stopped) {
        stopped = false;
        failures = 0;
        connect();
      } else if (state === 'background') {
        stop();
      }
    });
    return () => {
      stop();
      sub.remove();
    };
  }, [deployment, session]);
}

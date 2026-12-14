import type { Discovery, Session } from '@open-proactive-agent/protocol';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Api } from './api';
import { getItem, keys, removeItem, setItem } from './storage';

export interface Deployment {
  /** What the user typed or scanned, normalized. */
  url: string;
  discovery: Discovery;
}

interface SessionState {
  ready: boolean;
  deployment: Deployment | null;
  session: Session | null;
  api: Api | null;
  setDeployment: (d: Deployment | null) => Promise<void>;
  signIn: (s: Session) => Promise<void>;
  signOut: () => Promise<void>;
}

const Ctx = createContext<SessionState | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [deployment, setDep] = useState<Deployment | null>(null);
  const [session, setSession] = useState<Session | null>(null);

  useEffect(() => {
    (async () => {
      const [d, s] = await Promise.all([getItem<Deployment>(keys.deployment), getItem<Session>(keys.session)]);
      setDep(d);
      if (s && new Date(s.expiresAt).getTime() > Date.now()) setSession(s);
      setReady(true);
    })();
  }, []);

  const clearSession = useCallback(async () => {
    setSession(null);
    await removeItem(keys.session);
  }, []);

  const api = useMemo(
    () => (deployment && session ? new Api(deployment.discovery.apiBase, session.token, () => void clearSession()) : null),
    [deployment, session, clearSession],
  );

  const value: SessionState = {
    ready,
    deployment,
    session,
    api,
    setDeployment: async (d) => {
      setDep(d);
      if (d) await setItem(keys.deployment, d);
      else await removeItem(keys.deployment);
    },
    signIn: async (s) => {
      setSession(s);
      await setItem(keys.session, s);
    },
    signOut: async () => {
      try {
        await api?.signOut();
      } catch {
        /* the token may already be gone server-side */
      }
      await clearSession();
    },
  };

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useSession(): SessionState {
  const v = useContext(Ctx);
  if (!v) throw new Error('useSession outside SessionProvider');
  return v;
}

/** Use inside signed-in screens: the api is guaranteed there by the root layout. */
export function useApi(): Api {
  const { api } = useSession();
  if (!api) throw new Error('Not signed in');
  return api;
}

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createContext, use, useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';

import { ApiError, createApi, type Api } from './api';
import { accountId, forgetToken, loadAccounts, saveAccounts, saveToken, storage } from './storage';
import type { Session } from './types';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 60_000,
      retry: (count, error) => count < 2 && !(error instanceof ApiError && error.status >= 400 && error.status < 500),
    },
  },
});

interface SessionValue {
  /** The server in use, or null when signed out. */
  api: Api | null;
  /** Every account that can be switched to without a password, the one in use included. */
  sessions: Session[];
  /** True when the server stopped accepting the saved sign-in. */
  expired: boolean;
  /** Adds the account, or refreshes it, and starts using it. */
  signIn: (session: Session) => void;
  switchTo: (session: Session) => void;
  /** Signs out of the server in use and moves on to the next account, if there is one. */
  signOut: () => void;
}

const SessionContext = createContext<SessionValue | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [accounts, setAccounts] = useState(loadAccounts);
  const [expired, setExpired] = useState(false);
  const { sessions, activeId } = accounts;
  const session = sessions.find((known) => accountId(known) === activeId);

  useEffect(() => saveAccounts(accounts), [accounts]);

  const forget = useCallback((gone: Session, hasExpired: boolean) => {
    const id = accountId(gone);
    void forgetToken(gone);
    queryClient.removeQueries({ queryKey: [id] });
    setAccounts((old) => {
      const rest = old.sessions.filter((known) => accountId(known) !== id);
      if (old.activeId !== id) return { ...old, sessions: rest };
      // An expired sign-in stops at the sign-in screen, which explains it, instead of changing server unasked.
      return { sessions: rest, activeId: !hasExpired && rest[0] ? accountId(rest[0]) : null };
    });
    if (hasExpired) {
      storage.set('lastServer', gone.serverUrl);
      setExpired(true);
    }
  }, []);

  const api = useMemo(() => (session ? createApi(session, () => forget(session, true)) : null), [session, forget]);

  const signIn = useCallback((next: Session) => {
    const id = accountId(next);
    saveToken(next);
    storage.set('lastServer', next.serverUrl);
    setExpired(false);
    setAccounts((old) => ({
      sessions: old.sessions.some((known) => accountId(known) === id)
        ? old.sessions.map((known) => (accountId(known) === id ? next : known))
        : [...old.sessions, next],
      activeId: id,
    }));
  }, []);

  const switchTo = useCallback((next: Session) => {
    setExpired(false);
    setAccounts((old) => ({ ...old, activeId: accountId(next) }));
  }, []);

  const value = useMemo<SessionValue>(
    () => ({
      api,
      sessions,
      expired,
      signIn,
      switchTo,
      signOut: () => {
        if (!api) return;
        void api.signOut().catch(() => {});
        forget(api.session, false);
      },
    }),
    [api, sessions, expired, signIn, switchTo, forget],
  );

  return (
    <SessionContext value={value}>
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    </SessionContext>
  );
}

export function useSession() {
  const value = use(SessionContext);
  if (!value) throw new Error('useSession must be used inside SessionProvider');
  return value;
}

/** For screens that only exist while signed in. */
export function useApi(): Api {
  const { api } = useSession();
  if (!api) throw new Error('This screen needs a signed-in session');
  return api;
}

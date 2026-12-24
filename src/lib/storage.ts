import * as SecureStore from 'expo-secure-store';
import { createMMKV } from 'react-native-mmkv';

import type { Session } from './types';

export const storage = createMMKV({ id: 'matinee' });

const ACCOUNTS = 'accounts';
const ACTIVE = 'activeAccount';
/** Where the only account was kept before the app could hold several. */
const OLD_SESSION = 'session';
const OLD_TOKEN = 'matinee.token';

type Account = Omit<Session, 'token'>;

/** One person on one server. Keychain keys allow only letters, digits, '.', '-' and '_'. */
export const accountId = ({ serverUrl, userId }: Account) => `${serverUrl}_${userId}`.replace(/[^\w.-]/g, '_');

const tokenKey = (account: Account) => `matinee.token.${accountId(account)}`;

export interface Accounts {
  sessions: Session[];
  activeId: string | null;
}

/** Everything except the access tokens lives in MMKV; the tokens stay in the Keychain. */
export function loadAccounts(): Accounts {
  adoptOldSession();
  const saved = JSON.parse(storage.getString(ACCOUNTS) ?? '[]') as Account[];
  const sessions = saved.flatMap((account) => {
    const token = SecureStore.getItem(tokenKey(account));
    return token ? [{ ...account, token }] : [];
  });
  return { sessions, activeId: storage.getString(ACTIVE) ?? null };
}

export function saveAccounts({ sessions, activeId }: Accounts) {
  storage.set(ACCOUNTS, JSON.stringify(sessions.map(({ token: _token, ...account }) => account)));
  if (activeId) storage.set(ACTIVE, activeId);
  else storage.remove(ACTIVE);
}

export function saveToken(session: Session) {
  SecureStore.setItem(tokenKey(session), session.token);
}

export const forgetToken = (session: Session) => SecureStore.deleteItemAsync(tokenKey(session));

function adoptOldSession() {
  const saved = storage.getString(OLD_SESSION);
  if (!saved) return;
  const token = SecureStore.getItem(OLD_TOKEN);
  if (token) {
    const session: Session = { ...(JSON.parse(saved) as Account), token };
    saveToken(session);
    saveAccounts({ sessions: [session], activeId: accountId(session) });
  }
  storage.remove(OLD_SESSION);
  void SecureStore.deleteItemAsync(OLD_TOKEN);
}

/** Jellyfin identifies devices by this id, so it must survive restarts. */
export function deviceId(): string {
  let id = storage.getString('deviceId');
  if (!id) {
    id = Array.from({ length: 32 }, () => Math.floor(Math.random() * 16).toString(16)).join('');
    storage.set('deviceId', id);
  }
  return id;
}

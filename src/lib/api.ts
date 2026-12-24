import { accountId, deviceId } from './storage';
import type { Item, ItemList, Session } from './types';

export const APP_VERSION = '1.0.0';
export const TICKS = 10_000_000;

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

type Query = Record<string, string | number | boolean | undefined>;

function queryString(query?: Query) {
  if (!query) return '';
  const parts = Object.entries(query)
    .filter(([, value]) => value !== undefined)
    .map(([key, value]) => `${key}=${encodeURIComponent(String(value))}`);
  return parts.length ? `?${parts.join('&')}` : '';
}

export function authHeader(token?: string) {
  const base = `MediaBrowser Client="Matinee", Device="iPhone", DeviceId="${deviceId()}", Version="${APP_VERSION}"`;
  return token ? `${base}, Token="${token}"` : base;
}

interface RequestOptions {
  method?: 'GET' | 'POST' | 'DELETE';
  query?: Query;
  body?: unknown;
  token?: string;
  timeout?: number;
}

async function request<T>(server: string, path: string, options: RequestOptions = {}): Promise<T> {
  const { method = 'GET', query, body, token, timeout = 15_000 } = options;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);
  let response: Response;
  let text: string;
  try {
    response = await fetch(`${server}${path}${queryString(query)}`, {
      method,
      signal: controller.signal,
      headers: {
        Accept: 'application/json',
        Authorization: authHeader(token),
        ...(body === undefined ? null : { 'Content-Type': 'application/json' }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    text = await response.text();
  } catch {
    throw new ApiError(0, 'The server didn’t respond. Check that it’s running and that this iPhone can reach it.');
  } finally {
    clearTimeout(timer);
  }
  if (!response.ok) throw new ApiError(response.status, `The server answered with error ${response.status}.`);
  return (text ? JSON.parse(text) : undefined) as T;
}

/* ---------- Before sign-in ---------- */

export interface ServerInfo {
  url: string;
  name: string;
  version: string;
}

/** Addresses to try for what the person typed, most specific first. */
export function candidateUrls(input: string): string[] {
  const typed = input.trim().replace(/\/+$/, '').replace(/\/web(\/.*)?$/, '');
  if (!typed) return [];
  if (/^https?:\/\//i.test(typed)) return [typed];
  const [host, ...path] = typed.split('/');
  const suffix = path.length ? `/${path.join('/')}` : '';
  if (/:\d+$/.test(host)) return [`http://${host}${suffix}`, `https://${host}${suffix}`];
  return [`https://${host}${suffix}`, `http://${host}:8096${suffix}`, `http://${host}${suffix}`];
}

export async function findServer(input: string): Promise<ServerInfo> {
  const attempts = candidateUrls(input).map(async (url): Promise<ServerInfo> => {
    const info = await request<{ ServerName: string; Version: string; Id: string }>(url, '/System/Info/Public', {
      timeout: 8_000,
    });
    if (!info?.Id || !info.Version) throw new ApiError(0, 'Not a Jellyfin server');
    return { url, name: info.ServerName, version: info.Version };
  });
  // Every address is tried at once, but the preferred one wins if several answer.
  const results = await Promise.allSettled(attempts);
  for (const result of results) if (result.status === 'fulfilled') return result.value;
  throw new ApiError(0, 'No Jellyfin server answered at that address. Check the address and that you’re on the same network.');
}

interface AuthResult {
  AccessToken: string;
  User: { Id: string; Name: string };
}

const toSession = (server: ServerInfo, result: AuthResult): Session => ({
  serverUrl: server.url,
  serverName: server.name,
  userId: result.User.Id,
  userName: result.User.Name,
  token: result.AccessToken,
});

export async function signIn(server: ServerInfo, username: string, password: string) {
  try {
    const result = await request<AuthResult>(server.url, '/Users/AuthenticateByName', {
      method: 'POST',
      body: { Username: username, Pw: password },
    });
    return toSession(server, result);
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) {
      throw new ApiError(401, 'That username and password don’t match. Try again.');
    }
    throw error;
  }
}

export const quickConnect = {
  enabled: (server: ServerInfo) => request<boolean>(server.url, '/QuickConnect/Enabled'),
  start: (server: ServerInfo) =>
    request<{ Code: string; Secret: string }>(server.url, '/QuickConnect/Initiate', { method: 'POST' }),
  approved: async (server: ServerInfo, secret: string) =>
    (await request<{ Authenticated: boolean }>(server.url, '/QuickConnect/Connect', { query: { secret } }))
      .Authenticated,
  finish: async (server: ServerInfo, secret: string) =>
    toSession(
      server,
      await request<AuthResult>(server.url, '/Users/AuthenticateWithQuickConnect', {
        method: 'POST',
        body: { Secret: secret },
      }),
    ),
};

/* ---------- Signed in ---------- */

const LIST_FIELDS = 'Overview,PrimaryImageAspectRatio';
const SEARCHABLE_TYPES = 'Movie,Series,Episode,BoxSet,Video,MusicVideo';
const VIDEO_LIBRARIES = new Set(['movies', 'tvshows', 'homevideos', 'boxsets', 'musicvideos', 'mixed']);

export function createApi(session: Session, onExpired: () => void) {
  const { serverUrl, userId, token } = session;

  const call = async <T>(path: string, options: RequestOptions = {}) => {
    try {
      return await request<T>(serverUrl, path, { ...options, token });
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) onExpired();
      throw error;
    }
  };
  const list = (path: string, query?: Query) => call<ItemList>(path, { query: { userId, ...query } });

  return {
    /** Starts every query key, so servers never share cached data. */
    id: accountId(session),
    session,
    call,
    absolute: (path: string) => (path.startsWith('http') ? path : `${serverUrl}${path}`),

    libraries: async () =>
      (await list('/UserViews')).Items.filter((view) => VIDEO_LIBRARIES.has(view.CollectionType ?? 'mixed')),
    resume: async () =>
      (await list('/UserItems/Resume', { limit: 12, mediaTypes: 'Video', fields: LIST_FIELDS })).Items,
    nextUp: async () =>
      (await list('/Shows/NextUp', { limit: 12, enableResumable: false, fields: LIST_FIELDS })).Items,
    latest: (parentId: string) =>
      call<Item[]>('/Items/Latest', { query: { userId, parentId, limit: 16, fields: LIST_FIELDS } }),

    items: (options: {
      parentId: string;
      collectionType?: string;
      sortBy: string;
      sortOrder: string;
      startIndex: number;
      limit: number;
      unwatched?: boolean;
      searchTerm?: string;
    }) => {
      const { collectionType, unwatched, searchTerm, ...query } = options;
      const types = { movies: 'Movie', tvshows: 'Series', boxsets: 'BoxSet' }[collectionType ?? ''] ?? (searchTerm ? SEARCHABLE_TYPES : undefined);
      return list('/Items', {
        ...query,
        searchTerm: searchTerm || undefined,
        includeItemTypes: types,
        recursive: types ? true : undefined,
        filters: unwatched ? 'IsUnplayed' : undefined,
        fields: LIST_FIELDS,
      });
    },
    search: async (searchTerm: string) =>
      (
        await list('/Items', {
          searchTerm,
          recursive: true,
          includeItemTypes: SEARCHABLE_TYPES,
          limit: 40,
          fields: LIST_FIELDS,
        })
      ).Items,

    item: (id: string) => call<Item>(`/Items/${id}`, { query: { userId } }),
    seasons: async (seriesId: string) => (await list(`/Shows/${seriesId}/Seasons`)).Items,
    episodes: async (seriesId: string, seasonId: string) =>
      (await list(`/Shows/${seriesId}/Episodes`, { seasonId, fields: 'Overview' })).Items,
    seriesNextUp: async (seriesId: string) =>
      (await list('/Shows/NextUp', { seriesId, limit: 1, enableResumable: true })).Items[0] ?? null,
    episodeAfter: async (episode: Item) => {
      if (episode.Type !== 'Episode' || !episode.SeriesId) return null;
      const { Items } = await list(`/Shows/${episode.SeriesId}/Episodes`, { startItemId: episode.Id, limit: 2 });
      return Items.find((item) => item.Id !== episode.Id) ?? null;
    },

    setPlayed: (id: string, played: boolean) =>
      call(`/UserPlayedItems/${id}`, { method: played ? 'POST' : 'DELETE', query: { userId } }),
    setFavorite: (id: string, favorite: boolean) =>
      call(`/UserFavoriteItems/${id}`, { method: favorite ? 'POST' : 'DELETE', query: { userId } }),
    signOut: () => request(serverUrl, '/Sessions/Logout', { method: 'POST', token }),
  };
}

export type Api = ReturnType<typeof createApi>;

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
  signal?: AbortSignal;
}

async function request<T>(server: string, path: string, options: RequestOptions = {}): Promise<T> {
  const { method = 'GET', query, body, token, timeout = 15_000, signal } = options;
  const controller = new AbortController();
  const abort = () => controller.abort();
  const timer = setTimeout(abort, timeout);
  if (signal?.aborted) controller.abort();
  else signal?.addEventListener('abort', abort, { once: true });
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
    signal?.removeEventListener('abort', abort);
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

const NO_SERVER_MESSAGE =
  'No Jellyfin server answered at that address. Check the address and that you’re on the same network.';
const PREFERRED_GRACE_MS = 1_000;
const LOCAL_SUFFIXES = ['.local', '.lan', '.home', '.internal', '.home.arpa'];

function isPrivateIpv4(host: string): boolean {
  const parts = host.split('.');
  if (parts.length !== 4) return false;
  const octets = parts.map((part) => (/^(0|[1-9]\d{0,2})$/.test(part) ? Number(part) : NaN));
  if (octets.some((octet) => Number.isNaN(octet) || octet > 255)) return false;
  const [a, b] = octets;
  return (
    a === 127 ||
    a === 10 ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 169 && b === 254) ||
    (a === 100 && b >= 64 && b <= 127)
  );
}

function isLocalHost(rawHost: string): boolean {
  const host = rawHost.toLowerCase().replace(/\.$/, '');
  if (!host || host.includes('..')) return false;
  if (host.includes(':')) {
    const ipv6 = host.replace(/^\[|\]$/g, '');
    return ipv6 === '::1' || /^(fe[89ab][0-9a-f]|f[cd][0-9a-f]{2}):/.test(ipv6);
  }
  if (host === 'localhost') return true;
  if (!host.includes('.')) return !/^\d+$/.test(host);
  if (isPrivateIpv4(host)) return true;
  return LOCAL_SUFFIXES.some((suffix) => host.endsWith(suffix));
}

/** Never downgrade to unencrypted http:// on a public host sooner than the full timeout. */
function mayCutWaitShort(url: string): boolean {
  try {
    const parsed = new URL(url);
    if (parsed.protocol === 'https:') return true;
    return isLocalHost(parsed.hostname);
  } catch {
    return false;
  }
}

export async function findServer(input: string): Promise<ServerInfo> {
  const urls = candidateUrls(input);
  if (!urls.length) throw new ApiError(0, NO_SERVER_MESSAGE);

  return new Promise<ServerInfo>((resolve, reject) => {
    const settled = urls.map(() => false);
    const answers: (ServerInfo | undefined)[] = urls.map(() => undefined);
    const controller = new AbortController();
    let graceTimer: ReturnType<typeof setTimeout> | undefined;
    let done = false;

    const finish = (outcome: ServerInfo | ApiError) => {
      if (done) return;
      done = true;
      if (graceTimer !== undefined) {
        clearTimeout(graceTimer);
        graceTimer = undefined;
      }
      controller.abort();
      if (outcome instanceof ApiError) reject(outcome);
      else resolve(outcome);
    };

    const onSettle = (index: number, server?: ServerInfo) => {
      if (done) return;
      settled[index] = true;
      if (server) answers[index] = server;

      // Return as soon as an answered candidate has no more preferred addresses still pending.
      for (let i = 0; i < urls.length; i++) {
        if (answers[i]) {
          finish(answers[i]!);
          return;
        }
        if (!settled[i]) break;
      }

      if (settled.every(Boolean)) {
        finish(new ApiError(0, NO_SERVER_MESSAGE));
        return;
      }

      // Give silent preferred addresses at most 1 s once an eligible answer arrives.
      if (graceTimer === undefined && answers.some((answer) => answer && mayCutWaitShort(answer.url))) {
        graceTimer = setTimeout(() => {
          const winner = answers.find((answer): answer is ServerInfo => answer !== undefined);
          if (winner) finish(winner);
        }, PREFERRED_GRACE_MS);
      }
    };

    // Every address is tried at once; the preferred one wins if it answers in time.
    urls.forEach((url, index) => {
      request<{ ServerName: string; Version: string; Id: string }>(url, '/System/Info/Public', {
        timeout: 8_000,
        signal: controller.signal,
      })
        .then((info) => {
          if (!info?.Id || !info.Version) throw new ApiError(0, 'Not a Jellyfin server');
          onSettle(index, { url, name: info.ServerName, version: info.Version });
        })
        .catch(() => onSettle(index));
    });
  });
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

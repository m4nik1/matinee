import type { InfiniteData, Query, QueryClient } from '@tanstack/react-query';

import type { Api } from './api';
import type { Item, ItemList, UserData } from './types';

export type Snapshot = [readonly unknown[], unknown];

const ITEM_QUERY_KINDS = new Set(['item', 'resume', 'nextUp', 'latest', 'items', 'search', 'seriesNextUp', 'episodes']);

interface AccountState {
  pendingMarks: number;
  generation: number;
  pendingItemRefetches: Set<string>;
}

const clientStates = new WeakMap<QueryClient, Map<string, AccountState>>();

function getAccountState(client: QueryClient, accountId: string): AccountState {
  let byAccount = clientStates.get(client);
  if (!byAccount) {
    byAccount = new Map();
    clientStates.set(client, byAccount);
  }
  let state = byAccount.get(accountId);
  if (!state) {
    state = { pendingMarks: 0, generation: 0, pendingItemRefetches: new Set() };
    byAccount.set(accountId, state);
  }
  return state;
}

function mergeUserData(item: Item, patch: Partial<UserData>): Item {
  const base: UserData = item.UserData ?? {
    PlaybackPositionTicks: 0,
    IsFavorite: false,
    Played: false,
  };
  return { ...item, UserData: { ...base, ...patch } };
}

function patchList(items: Item[], itemId: string, patch: Partial<UserData>): Item[] {
  let changed = false;
  const next = items.map((item) => {
    if (item.Id !== itemId) return item;
    changed = true;
    return mergeUserData(item, patch);
  });
  return changed ? next : items;
}

function patchQueryData(kind: unknown, data: unknown, itemId: string, patch: Partial<UserData>): unknown {
  if (!data) return data;
  switch (kind) {
    case 'item':
    case 'seriesNextUp': {
      const item = data as Item;
      return item.Id === itemId ? mergeUserData(item, patch) : data;
    }
    case 'resume':
    case 'nextUp':
    case 'search':
    case 'episodes':
    case 'seasons':
      return patchList(data as Item[], itemId, patch);
    case 'latest': {
      const entry = data as { library: Item; items: Item[] };
      const items = patchList(entry.items, itemId, patch);
      return items === entry.items ? data : { ...entry, items };
    }
    case 'items': {
      const infinite = data as InfiniteData<ItemList>;
      let changed = false;
      const pages = infinite.pages.map((page) => {
        const Items = patchList(page.Items, itemId, patch);
        if (Items === page.Items) return page;
        changed = true;
        return { ...page, Items };
      });
      return changed ? { ...infinite, pages } : data;
    }
    default:
      return data;
  }
}

function findItemInData(kind: unknown, data: unknown, itemId: string): Item | undefined {
  if (!data) return undefined;
  switch (kind) {
    case 'item':
    case 'seriesNextUp': {
      const item = data as Item;
      return item.Id === itemId ? item : undefined;
    }
    case 'resume':
    case 'nextUp':
    case 'search':
    case 'episodes':
    case 'seasons':
      return (data as Item[]).find((item) => item.Id === itemId);
    case 'latest':
      return (data as { library: Item; items: Item[] }).items.find((item) => item.Id === itemId);
    case 'items': {
      for (const page of (data as InfiniteData<ItemList>).pages) {
        const match = page.Items.find((item) => item.Id === itemId);
        if (match) return match;
      }
      return undefined;
    }
    default:
      return undefined;
  }
}

/** Sets cached query data without clearing an existing invalidation flag. */
function setQueryDataPreservingInvalidation(client: QueryClient, key: readonly unknown[], data: unknown) {
  const query = client.getQueryCache().find({ queryKey: key, exact: true });
  const wasInvalidated = query?.state.isInvalidated ?? false;
  client.setQueryData(key, data);
  if (wasInvalidated) {
    void client.invalidateQueries({ queryKey: key, exact: true, refetchType: 'none' });
  }
}

/** Updates one item's UserData everywhere it is cached for this account, mounted or not. */
export function patchUserData(
  client: QueryClient,
  accountId: string,
  itemId: string,
  patch: Partial<UserData>,
): Snapshot[] {
  const snapshots: Snapshot[] = [];
  for (const query of client.getQueryCache().findAll({ queryKey: [accountId] })) {
    const previous = query.state.data;
    if (previous === undefined) continue;
    const next = patchQueryData(query.queryKey[1], previous, itemId, patch);
    if (next !== previous) {
      snapshots.push([query.queryKey, previous]);
      setQueryDataPreservingInvalidation(client, query.queryKey, next);
    }
  }
  return snapshots;
}

export function restoreUserData(client: QueryClient, snapshots?: Snapshot[]) {
  if (!snapshots) return;
  for (const [key, data] of snapshots) {
    setQueryDataPreservingInvalidation(client, key, data);
  }
}

/** Cancels in-flight refetches that could overwrite an optimistic change, then patches cached data. */
export async function optimisticMark(
  client: QueryClient,
  accountId: string,
  item: Item,
  mark: 'Played' | 'IsFavorite',
  on: boolean,
): Promise<Snapshot[]> {
  const state = getAccountState(client, accountId);
  state.pendingMarks += 1;
  state.generation += 1;

  const seriesId = item.Type === 'Series' ? item.Id : item.SeriesId;
  const predicate = (query: Query) => {
    const kind = query.queryKey[1];
    if (typeof kind !== 'string' || !ITEM_QUERY_KINDS.has(kind)) return false;
    if (kind === 'item') return query.queryKey[2] === item.Id;
    // Leave initial loads alone so tapping Favourite on a show doesn't stall its episodes query.
    if (query.state.data === undefined) return false;
    if (kind === 'episodes' || kind === 'seriesNextUp') {
      return seriesId !== undefined && query.queryKey[2] === seriesId;
    }
    return true;
  };

  // Remember every in-flight refetch we are about to cancel so it restarts once pending marks settle.
  const cancelled = client
    .getQueryCache()
    .findAll({ queryKey: [accountId], predicate })
    .filter((query) => query.state.fetchStatus === 'fetching');

  await client.cancelQueries({ queryKey: [accountId], predicate });

  const patch: Partial<UserData> =
    mark === 'Played' ? { Played: on, PlaybackPositionTicks: 0, PlayedPercentage: 0 } : { IsFavorite: on };
  const snapshots = patchUserData(client, accountId, item.Id, patch);

  for (const query of cancelled) {
    void client.invalidateQueries({ queryKey: query.queryKey, exact: true, refetchType: 'none' });
  }
  return snapshots;
}

async function refetchAndPatchItem(client: QueryClient, api: Api, itemId: string, retries = 2): Promise<void> {
  const state = getAccountState(client, api.id);
  if (state.pendingMarks > 0) {
    state.pendingItemRefetches.add(itemId);
    return;
  }
  const startedGen = state.generation;
  try {
    const fresh = await api.item(itemId);
    if (state.pendingMarks > 0) {
      // A newer mark is still in flight; drop this stale answer and re-fetch once it settles.
      state.pendingItemRefetches.add(itemId);
      return;
    }
    if (state.generation !== startedGen) {
      // A newer mark started and settled while api.item was in flight; never overwrite it with stale data.
      if (retries > 0) await refetchAndPatchItem(client, api, itemId, retries - 1);
      else await client.invalidateQueries({ queryKey: [api.id, 'item', itemId], exact: true, refetchType: 'none' });
      return;
    }
    await client.cancelQueries({ queryKey: [api.id, 'item', itemId], exact: true });
    if (state.pendingMarks > 0) {
      state.pendingItemRefetches.add(itemId);
      return;
    }
    if (state.generation !== startedGen) {
      if (retries > 0) await refetchAndPatchItem(client, api, itemId, retries - 1);
      else await client.invalidateQueries({ queryKey: [api.id, 'item', itemId], exact: true, refetchType: 'none' });
      return;
    }
    client.setQueryData([api.id, 'item', itemId], fresh);
    if (fresh.UserData) patchUserData(client, api.id, itemId, fresh.UserData);
  } catch {
    if (state.pendingMarks > 0) {
      state.pendingItemRefetches.add(itemId);
    } else {
      await client.invalidateQueries({ queryKey: [api.id, 'item', itemId], exact: true, refetchType: 'none' });
    }
  }
}

async function markWatchedStale(client: QueryClient, api: Api, item: Item, refetchSelfSeries: boolean) {
  const state = getAccountState(client, api.id);
  const tasks: Promise<unknown>[] = [
    client.invalidateQueries({ queryKey: [api.id, 'resume'], exact: true, refetchType: 'none' }),
    // Jellyfin drops watched items from /Items/Latest by default.
    client.invalidateQueries({ queryKey: [api.id, 'latest'], refetchType: 'none' }),
    // Items enter and leave unwatched-filtered lists when watched state changes; other library pages stay patched in place.
    client.invalidateQueries({
      queryKey: [api.id, 'items'],
      predicate: (query) => Boolean(query.queryKey[5]),
      refetchType: 'none',
    }),
  ];

  if (item.Type === 'Episode' && item.SeriesId) {
    tasks.push(
      client.invalidateQueries({ queryKey: [api.id, 'nextUp'], exact: true, refetchType: 'none' }),
      client.invalidateQueries({ queryKey: [api.id, 'seriesNextUp', item.SeriesId], exact: true, refetchType: 'none' }),
    );
    state.pendingItemRefetches.add(item.SeriesId);
  } else if (item.Type === 'Series') {
    tasks.push(
      client.invalidateQueries({ queryKey: [api.id, 'nextUp'], exact: true, refetchType: 'none' }),
      client.invalidateQueries({ queryKey: [api.id, 'seriesNextUp', item.Id], exact: true, refetchType: 'none' }),
      client.invalidateQueries({ queryKey: [api.id, 'episodes', item.Id], refetchType: 'none' }),
      client.invalidateQueries({ queryKey: [api.id, 'seasons', item.Id], exact: true, refetchType: 'none' }),
    );
    if (refetchSelfSeries) state.pendingItemRefetches.add(item.Id);
  }

  await Promise.all(tasks);
}

/** Runs invalidated active queries and deferred item refetches once no marks remain in flight. */
async function flushDeferred(client: QueryClient, api: Api): Promise<void> {
  const state = getAccountState(client, api.id);
  if (state.pendingMarks > 0) return;

  const itemIds = [...state.pendingItemRefetches];
  state.pendingItemRefetches.clear();

  await Promise.all([
    client.refetchQueries(
      {
        queryKey: [api.id],
        type: 'active',
        predicate: (query) => query.state.isInvalidated,
      },
      // A refetch already under way may have read the server before the change was saved, so start it again.
      { cancelRefetch: true },
    ),
    ...itemIds.map((itemId) => refetchAndPatchItem(client, api, itemId)),
  ]);
}

/** Refreshes only the queries affected by a Watched/Favourite toggle, plus any cancelled earlier refresh. */
export async function afterMark(
  client: QueryClient,
  api: Api,
  item: Item,
  mark: 'Played' | 'IsFavorite',
): Promise<void> {
  const state = getAccountState(client, api.id);
  state.pendingMarks = Math.max(0, state.pendingMarks - 1);
  if (mark === 'Played') await markWatchedStale(client, api, item, true);
  await flushDeferred(client, api);
}

/** Rolls back a failed mark and restarts any previously cancelled refreshes once no other marks are pending. */
export async function rollbackMark(
  client: QueryClient,
  api: Api,
  snapshots?: Snapshot[],
  item?: Item,
  mark?: 'Played' | 'IsFavorite',
): Promise<void> {
  const state = getAccountState(client, api.id);
  if (item && mark && snapshots?.length) {
    // Patch back only the fields this mark changed so an overlapping mark on the same item is preserved.
    let previousUserData: UserData | undefined;
    for (const [key, data] of snapshots) {
      const found = findItemInData(key[1], data, item.Id);
      if (found?.UserData) {
        previousUserData = found.UserData;
        break;
      }
    }
    if (previousUserData) {
      const revert: Partial<UserData> =
        mark === 'Played'
          ? {
              Played: previousUserData.Played,
              PlaybackPositionTicks: previousUserData.PlaybackPositionTicks,
              PlayedPercentage: previousUserData.PlayedPercentage,
            }
          : { IsFavorite: previousUserData.IsFavorite };
      patchUserData(client, api.id, item.Id, revert);
    } else {
      restoreUserData(client, snapshots);
    }
  } else {
    restoreUserData(client, snapshots);
  }
  state.pendingMarks = Math.max(0, state.pendingMarks - 1);
  await flushDeferred(client, api);
}

/** Refetches the item whose playback just stopped and updates every dependent cache entry. */
export async function refreshAfterPlayback(client: QueryClient, api: Api, item: Item): Promise<void> {
  const state = getAccountState(client, api.id);
  state.pendingItemRefetches.add(item.Id);
  await markWatchedStale(client, api, item, false);
  await flushDeferred(client, api);
}

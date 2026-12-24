import { useInfiniteQuery } from '@tanstack/react-query';
import type { ReactElement } from 'react';
import { ActivityIndicator, FlatList, StyleSheet, View, useWindowDimensions } from 'react-native';

import { useApi } from '@/lib/session';
import type { View as Layout } from '@/lib/view';
import { GUTTER, colors } from '@/theme';

import { ListRow, PosterCard, WideCard } from './Cards';
import { Loading, Notice } from './Status';

const PAGE = 60;
const GAP = 14;

interface Props {
  parentId: string;
  collectionType?: string;
  sortBy?: string;
  sortOrder?: 'Ascending' | 'Descending';
  unwatched?: boolean;
  searchTerm?: string;
  view?: Layout;
  header: ReactElement;
  emptyTitle?: string;
  emptyMessage: string;
}

export function Grid({
  parentId,
  collectionType,
  sortBy = 'SortName',
  sortOrder = 'Ascending',
  unwatched,
  searchTerm = '',
  view = 'posters',
  header,
  emptyTitle = 'Nothing here',
  emptyMessage,
}: Props) {
  const api = useApi();
  const { width } = useWindowDimensions();
  const columns = { posters: Math.max(3, Math.floor(width / 150)), wide: Math.max(1, Math.floor(width / 380)), list: 1 }[view];
  const Card = { posters: PosterCard, wide: WideCard, list: ListRow }[view];
  const cardWidth = Math.floor((width - GUTTER * 2 - GAP * (columns - 1)) / columns);
  const query = useInfiniteQuery({
    queryKey: [api.id, 'items', parentId, sortBy, sortOrder, unwatched, searchTerm],
    initialPageParam: 0,
    queryFn: ({ pageParam }) =>
      api.items({ parentId, collectionType, sortBy, sortOrder, unwatched, searchTerm, startIndex: pageParam, limit: PAGE }),
    getNextPageParam: (last, pages) => {
      const loaded = pages.reduce((sum, page) => sum + page.Items.length, 0);
      return last.Items.length && loaded < last.TotalRecordCount ? loaded : undefined;
    },
    // While typing, keep the last matches up until the new ones arrive. Any other change starts afresh.
    placeholderData: (previous, previousQuery) => {
      const key = previousQuery?.queryKey;
      const sameList = key && key[0] === api.id && key[2] === parentId && key[3] === sortBy && key[4] === sortOrder && key[5] === unwatched;
      return sameList ? previous : undefined;
    },
  });

  const empty = query.isPending || query.isPlaceholderData ? (
    <Loading />
  ) : query.isError ? (
    <Notice title="Can’t load this library" message={query.error.message} action="Try again" onAction={() => query.refetch()} />
  ) : (
    <Notice title={emptyTitle} message={emptyMessage} />
  );

  return (
    <FlatList
      key={`${view}-${columns}`}
      data={query.data?.pages.flatMap((page) => page.Items) ?? []}
      numColumns={columns}
      keyExtractor={(item) => item.Id}
      renderItem={({ item }) => (
        <View style={columns === 1 && styles.single}>
          <Card item={item} width={cardWidth} />
        </View>
      )}
      ListHeaderComponent={header}
      ListEmptyComponent={empty}
      ListFooterComponent={query.isFetchingNextPage ? <ActivityIndicator color={colors.blue} /> : undefined}
      onEndReached={() => {
        if (query.hasNextPage && !query.isFetchingNextPage) void query.fetchNextPage();
      }}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      onEndReachedThreshold={1.5}
      contentInsetAdjustmentBehavior="automatic"
      columnWrapperStyle={columns > 1 ? styles.column : undefined}
      contentContainerStyle={styles.content}
      style={{ backgroundColor: colors.navy }}
    />
  );
}

const styles = StyleSheet.create({
  column: { gap: GAP, paddingHorizontal: GUTTER },
  single: { paddingHorizontal: GUTTER },
  content: { flexGrow: 1, gap: 20, paddingTop: 12, paddingBottom: 120 },
});

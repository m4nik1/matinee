import { useQueries, useQuery } from '@tanstack/react-query';
import { LinearGradient } from 'expo-linear-gradient';
import { useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Row } from '@/components/Cards';
import { Queue } from '@/components/Queue';
import { Loading, Notice } from '@/components/Status';
import { Text } from '@/components/Text';
import { useApi } from '@/lib/session';
import type { Item } from '@/lib/types';
import { GUTTER, colors } from '@/theme';

const PLAYABLE = new Set(['Movie', 'Episode', 'Video', 'MusicVideo']);
const SUGGESTIONS = 6;

/** What's half-watched, then the next episode of every show that isn't already in the line. */
function lineUp(resume: Item[] = [], nextUp: Item[] = []) {
  const ids = new Set(resume.map((item) => item.Id));
  const shows = new Set(resume.flatMap((item) => item.SeriesId ?? []));
  return [...resume, ...nextUp.filter((item) => !ids.has(item.Id) && !(item.SeriesId && shows.has(item.SeriesId)))];
}

export default function Home() {
  const api = useApi();
  const insets = useSafeAreaInsets();
  const libraries = useQuery({ queryKey: [api.id, 'libraries'], queryFn: api.libraries });
  const resume = useQuery({ queryKey: [api.id, 'resume'], queryFn: api.resume });
  const nextUp = useQuery({ queryKey: [api.id, 'nextUp'], queryFn: api.nextUp });
  const latest = useQueries({
    queries: (libraries.data ?? [])
      .filter((library) => library.CollectionType !== 'boxsets')
      .map((library) => ({
        queryKey: [api.id, 'latest', library.Id],
        queryFn: async () => ({ library, items: await api.latest(library.Id) }),
      })),
  });
  const [refreshing, setRefreshing] = useState(false);

  const refresh = async () => {
    setRefreshing(true);
    await Promise.all([libraries, resume, nextUp, ...latest].map((query) => query.refetch()));
    setRefreshing(false);
  };

  if (libraries.isError) {
    return <Notice title="Can’t load your library" message={libraries.error.message} action="Try again" onAction={refresh} />;
  }
  if (libraries.isPending || resume.isPending || nextUp.isPending) return <Loading />;

  const started = lineUp(resume.data, nextUp.data);
  // With something to continue, the new arrivals can fill in below. Without, they decide what leads.
  if (!started.length && latest.some((query) => query.isPending)) return <Loading />;

  const added = latest.flatMap((query) => (query.data ? [query.data] : []));
  const queue = started.length
    ? started
    : added.flatMap(({ items }) => items).filter((item) => PLAYABLE.has(item.Type)).slice(0, SUGGESTIONS);

  const queued = new Set(queue.flatMap((item) => [item.Id, item.SeriesId ?? item.Id]));

  return (
    <View style={styles.screen}>
      <ScrollView
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.light} />}>
        {queue.length > 0 && (
          <View style={styles.lead}>
            <Text variant="section" style={styles.title}>
              {started.length ? 'Keep watching' : 'Start something new'}
            </Text>
            {/* Whatever was watched last comes first, so a new leader sends the line back to its start. */}
            <Queue key={queue[0].Id} items={queue} />
          </View>
        )}
        {!queue.length && added.every(({ items }) => !items.length) && (
          <View style={styles.empty}>
            <Notice
              title="Nothing to watch yet"
              message="Add films or shows to a library in Jellyfin, then pull down to refresh."
            />
          </View>
        )}
        {added.map(({ library, items }) => (
          <Row key={library.Id} title={`New in ${library.Name}`} items={items.filter((item) => !queued.has(item.Id))} />
        ))}
      </ScrollView>
      {/* Keeps the clock readable when posters and the ticket scroll under it. */}
      <LinearGradient
        pointerEvents="none"
        colors={[colors.navy, colors.navy, 'rgba(0,11,37,0)']}
        locations={[0, 0.7, 1]}
        style={[styles.shade, { height: insets.top }]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.navy },
  shade: { position: 'absolute', top: 0, left: 0, right: 0 },
  content: { flexGrow: 1, paddingTop: 12, paddingBottom: 24, gap: 38 },
  lead: { gap: 14 },
  title: { paddingHorizontal: GUTTER },
  empty: { flex: 1 },
});

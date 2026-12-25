import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import * as Haptics from 'expo-haptics';
import { LinearGradient } from 'expo-linear-gradient';
import { router, useLocalSearchParams } from 'expo-router';
import { SymbolView, type SymbolViewProps } from 'expo-symbols';
import { memo, useCallback, useState } from 'react';
import {
  ActionSheetIOS,
  FlatList,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  useWindowDimensions,
  type ListRenderItemInfo,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Artwork } from '@/components/Artwork';
import { ProgressLine, play } from '@/components/Cards';
import { Chip } from '@/components/Chip';
import { Loading, Notice } from '@/components/Status';
import { Text } from '@/components/Text';
import { Ticket } from '@/components/Ticket';
import { afterMark, optimisticMark, rollbackMark } from '@/lib/cache';
import { duration, episodeCode, progress, seconds } from '@/lib/format';
import { backdrop, portrait, still } from '@/lib/images';
import { isPicture, streamsOf } from '@/lib/playback';
import { useApi } from '@/lib/session';
import type { Item, MediaStream } from '@/lib/types';
import { GUTTER, colors } from '@/theme';

const EMPTY_EPISODES: Item[] = [];
const episodeKey = (episode: Item) => episode.Id;

function EpisodeSeparator() {
  return <View style={styles.episodeGap} />;
}

export default function Details() {
  const { id, season } = useLocalSearchParams<{ id: string; season?: string }>();
  const api = useApi();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const { data: item, error, refetch } = useQuery({ queryKey: [api.id, 'item', id], queryFn: () => api.item(id) });
  const [tracks, setTracks] = useState<{ audio?: number; subtitle?: number }>({});
  const [chosenSeason, setChosenSeason] = useState<string>();
  const isSeries = item?.Type === 'Series';
  const seriesId = isSeries ? item.Id : undefined;
  const upNext = useQuery({
    queryKey: [api.id, 'seriesNextUp', id],
    queryFn: () => api.seriesNextUp(id),
    enabled: isSeries,
  });
  const seasons = useQuery({
    queryKey: [api.id, 'seasons', seriesId],
    queryFn: () => api.seasons(seriesId!),
    enabled: isSeries,
  });
  const currentSeason = chosenSeason ?? season ?? upNext.data?.SeasonId ?? seasons.data?.[0]?.Id;
  const episodes = useQuery({
    queryKey: [api.id, 'episodes', seriesId, currentSeason],
    queryFn: () => api.episodes(seriesId!, currentSeason!),
    enabled: isSeries && !!currentSeason,
  });
  const server = api.session.serverUrl;
  const renderEpisode = useCallback(
    ({ item: episode }: ListRenderItemInfo<Item>) => <Episode item={episode} server={server} />,
    [server],
  );

  if (error) return <Notice title="Can’t open this title" message={error.message} action="Try again" onAction={() => refetch()} />;
  if (!item) return <Loading />;

  const playable = isSeries ? upNext.data : item;
  const facts = [
    item.ProductionYear,
    !isSeries && item.RunTimeTicks ? duration(seconds(item.RunTimeTicks)) : null,
    item.OfficialRating,
    item.CommunityRating ? `${item.CommunityRating.toFixed(1)} of 10` : null,
  ].filter(Boolean);
  const streams = isSeries ? [] : streamsOf(item);
  const cast = item.People?.filter((person) => person.Type === 'Actor' || person.Type === 'GuestStar').slice(0, 20) ?? [];
  const episodesFailed = isSeries && (seasons.isError || episodes.isError);
  const episodeList = isSeries && !episodesFailed && !episodes.isPending ? (episodes.data ?? EMPTY_EPISODES) : EMPTY_EPISODES;

  const header = (
    <View style={styles.header}>
      <View>
        <Artwork
          source={backdrop(server, item) ?? still(server, item, 1280)}
          name=""
          priority="high"
          style={{ width, height: insets.top + width * 0.66 }}
        />
        <LinearGradient colors={['rgba(0,11,37,0)', colors.navy]} style={[styles.fade, { height: width * 0.4 }]} />
      </View>

      <View style={styles.block}>
        {item.Type === 'Episode' && item.SeriesId && (
          <Pressable
            accessibilityRole="link"
            onPress={() => router.push({ pathname: '/item/[id]', params: { id: item.SeriesId!, season: item.SeasonId } })}
            style={styles.series}>
            <Text variant="strong" color={colors.blue}>
              {item.SeriesName}, {episodeCode(item)}
            </Text>
          </Pressable>
        )}
        <Text variant="display">{item.Name}</Text>
        <View style={styles.facts}>
          {facts.map((fact) => (
            <Text key={String(fact)} variant="strong" color={colors.haze}>
              {fact}
            </Text>
          ))}
        </View>
      </View>

      {playable && (
        <View style={styles.block}>
          {isSeries && (
            <Text variant="strong">
              {episodeCode(playable)} {playable.Name}
            </Text>
          )}
          <Ticket item={playable} onPress={() => play(playable, isSeries ? {} : tracks)} />
          <Tracks
            label="Audio"
            options={streams.filter((stream) => stream.Type === 'Audio')}
            chosen={tracks.audio ?? item.MediaSources?.[0]?.DefaultAudioStreamIndex ?? undefined}
            onChoose={(audio) => setTracks({ ...tracks, audio })}
          />
          <Tracks
            label="Picture subtitles"
            none="Off"
            options={streams.filter(isPicture)}
            chosen={tracks.subtitle}
            onChoose={(subtitle) => setTracks({ ...tracks, subtitle })}
          />
        </View>
      )}

      <Marks item={item} />

      {item.Overview ? <Text style={styles.gutter}>{item.Overview}</Text> : null}
      {item.Genres?.length ? (
        <Text color={colors.haze} style={styles.gutter}>
          {item.Genres.join(', ')}
        </Text>
      ) : null}

      {isSeries &&
        (episodesFailed ? (
          <Notice
            title="Can’t load the episodes"
            message={(seasons.error ?? episodes.error)!.message}
            action="Try again"
            onAction={() => {
              void seasons.refetch();
              void episodes.refetch();
            }}
          />
        ) : (
          <View style={[styles.section, episodeList.length > 0 && styles.episodesHeader]}>
            {seasons.data?.length === 1 ? (
              <Text variant="section" style={styles.gutter}>
                {seasons.data[0].Name}
              </Text>
            ) : (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.seasons}>
                {seasons.data?.map((s) => (
                  <Chip key={s.Id} label={s.Name} selected={s.Id === currentSeason} onPress={() => setChosenSeason(s.Id)} />
                ))}
              </ScrollView>
            )}
            {episodes.isPending && <Loading />}
          </View>
        ))}
    </View>
  );

  const footer =
    cast.length > 0 ? (
      <View style={[styles.section, styles.castSection]}>
        <Text variant="section" style={styles.gutter}>
          Cast
        </Text>
        <FlatList
          horizontal
          data={cast}
          keyExtractor={(person, index) => `${person.Id}-${index}`}
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.cast}
          renderItem={({ item: person }) => (
            <View style={styles.person}>
              <Artwork
                source={portrait(server, person.Id, person.PrimaryImageTag)}
                name={person.Name}
                style={styles.face}
              />
              <Text variant="strong" numberOfLines={2}>
                {person.Name}
              </Text>
              {person.Role ? (
                <Text variant="small" color={colors.haze} numberOfLines={2}>
                  {person.Role}
                </Text>
              ) : null}
            </View>
          )}
        />
      </View>
    ) : undefined;

  return (
    <FlatList
      data={episodeList}
      keyExtractor={episodeKey}
      renderItem={renderEpisode}
      ItemSeparatorComponent={EpisodeSeparator}
      ListHeaderComponent={header}
      ListFooterComponent={footer}
      windowSize={5}
      style={{ backgroundColor: colors.navy }}
      contentInsetAdjustmentBehavior="never"
      contentContainerStyle={styles.content}
    />
  );
}

interface TracksProps {
  label: string;
  /** Name of a choice for no track at all. */
  none?: string;
  options: MediaStream[];
  chosen?: number;
  onChoose: (index: number) => void;
}

/** What Apple's player can't switch by itself is chosen before playing. */
function Tracks({ label, none, options, chosen, onChoose }: TracksProps) {
  const choices = [
    ...(none ? [{ name: none, index: -1 }] : []),
    ...options.map((stream) => ({ name: stream.DisplayTitle ?? stream.Language ?? `Track ${stream.Index}`, index: stream.Index })),
  ];
  if (choices.length < 2) return null;
  const current = choices.find((choice) => choice.index === chosen) ?? choices[0];
  const choose = () =>
    ActionSheetIOS.showActionSheetWithOptions(
      {
        title: label,
        options: [...choices.map((choice) => choice.name), 'Cancel'],
        cancelButtonIndex: choices.length,
        userInterfaceStyle: 'dark',
      },
      (index) => choices[index] && onChoose(choices[index].index),
    );
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${label}, ${current.name}`}
      onPress={choose}
      style={({ pressed }) => [styles.tracks, pressed && { opacity: 0.7 }]}>
      <Text>{label}</Text>
      <View style={styles.track}>
        <Text color={colors.blue} numberOfLines={1} style={styles.trackName}>
          {current.name}
        </Text>
        <SymbolView name="chevron.up.chevron.down" size={13} tintColor={colors.blue} />
      </View>
    </Pressable>
  );
}

function Marks({ item }: { item: Item }) {
  const api = useApi();
  const client = useQueryClient();
  const change = useMutation({
    mutationFn: ({ mark, on }: { mark: 'Played' | 'IsFavorite'; on: boolean }) =>
      mark === 'Played' ? api.setPlayed(item.Id, on) : api.setFavorite(item.Id, on),
    onMutate: async ({ mark, on }) => {
      void Haptics.selectionAsync();
      return optimisticMark(client, api.id, item, mark, on);
    },
    onError: (_error, { mark }, snapshots) => void rollbackMark(client, api, snapshots, item, mark),
    onSuccess: (_data, { mark }) => void afterMark(client, api, item, mark),
  });
  const played = item.UserData?.Played ?? false;
  const favorite = item.UserData?.IsFavorite ?? false;

  return (
    <View style={[styles.gutter, styles.marks]}>
      <Mark label="Watched" icon={played ? 'checkmark.circle.fill' : 'checkmark.circle'} on={played} onPress={() => change.mutate({ mark: 'Played', on: !played })} />
      <Mark label="Favourite" icon={favorite ? 'heart.fill' : 'heart'} on={favorite} onPress={() => change.mutate({ mark: 'IsFavorite', on: !favorite })} />
    </View>
  );
}

interface MarkProps {
  label: string;
  icon: SymbolViewProps['name'];
  on: boolean;
  onPress: () => void;
}

function Mark({ label, icon, on, onPress }: MarkProps) {
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityLabel={label}
      accessibilityState={{ checked: on }}
      onPress={onPress}
      style={({ pressed }) => [styles.mark, pressed && { opacity: 0.7 }]}>
      <SymbolView name={icon} size={20} tintColor={on ? colors.lilac : colors.light} />
      <Text variant="strong">{label}</Text>
    </Pressable>
  );
}

const Episode = memo(function Episode({ item, server }: { item: Item; server: string }) {
  return (
    <Pressable
      testID={`episode-${item.IndexNumber}`}
      accessibilityRole="button"
      accessibilityLabel={`Play episode ${item.IndexNumber}, ${item.Name}${item.UserData?.Played ? ', watched' : ''}`}
      accessibilityHint="Touch and hold for details"
      onPress={() => play(item)}
      onLongPress={() => router.push({ pathname: '/item/[id]', params: { id: item.Id } })}
      style={({ pressed }) => [styles.episode, pressed && { opacity: 0.7 }]}>
      <View style={styles.episodeArt}>
        <Artwork source={still(server, item, 400)} name="" style={styles.episodeStill} />
        <ProgressLine value={progress(item)} />
      </View>
      <View style={styles.episodeText}>
        <Text variant="strong" numberOfLines={2}>
          {item.IndexNumber != null ? `${item.IndexNumber}. ` : ''}
          {item.Name}
        </Text>
        <View style={styles.episodeMeta}>
          {item.UserData?.Played && <SymbolView name="checkmark" size={11} weight="bold" tintColor={colors.blue} />}
          <Text variant="small" color={colors.haze}>
            {duration(seconds(item.RunTimeTicks))}
          </Text>
        </View>
        {item.Overview ? (
          <Text variant="small" color={colors.haze} numberOfLines={2}>
            {item.Overview}
          </Text>
        ) : null}
      </View>
    </Pressable>
  );
});

const styles = StyleSheet.create({
  content: { paddingBottom: 60 },
  header: { gap: 20 },
  fade: { position: 'absolute', left: 0, right: 0, bottom: -1 },
  block: { paddingHorizontal: GUTTER, gap: 10 },
  gutter: { paddingHorizontal: GUTTER },
  series: { minHeight: 32, justifyContent: 'center' },
  facts: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 18, rowGap: 4 },
  tracks: { minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 20 },
  track: { flexShrink: 1, flexDirection: 'row', alignItems: 'center', gap: 6 },
  trackName: { flexShrink: 1 },
  marks: { flexDirection: 'row', gap: 10 },
  mark: { flex: 1, backgroundColor: colors.dusk, minHeight: 48, borderRadius: 9, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  section: { gap: 14, paddingTop: 8 },
  episodesHeader: { paddingBottom: 14 },
  episodeGap: { height: 14 },
  castSection: { marginTop: 20 },
  seasons: { paddingHorizontal: GUTTER, gap: 8 },
  episode: { flexDirection: 'row', gap: 14, paddingHorizontal: GUTTER },
  episodeArt: { width: 138 },
  episodeStill: { width: 138, height: 78, borderRadius: 8 },
  episodeText: { flex: 1, gap: 2 },
  episodeMeta: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  cast: { paddingHorizontal: GUTTER, gap: 14 },
  person: { width: 96, gap: 4 },
  face: { width: 96, height: 124, borderRadius: 8, marginBottom: 4 },
});

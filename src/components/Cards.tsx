import { router } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { FlatList, Pressable, StyleSheet, View } from 'react-native';

import { heading, subtitle, toWatch } from '@/lib/format';
import { poster, still } from '@/lib/images';
import { useApi } from '@/lib/session';
import type { Item } from '@/lib/types';
import { GUTTER, colors } from '@/theme';

import { Artwork } from './Artwork';
import { Text } from './Text';

export function openItem(item: Item) {
  if (item.Type === 'Season' && item.SeriesId) {
    router.push({ pathname: '/item/[id]', params: { id: item.SeriesId, season: item.Id } });
  } else if (item.IsFolder && item.Type !== 'Series') {
    router.push({ pathname: '/folder/[id]', params: { id: item.Id, name: item.Name } });
  } else {
    router.push({ pathname: '/item/[id]', params: { id: item.Id } });
  }
}

export const play = (item: Item, tracks: { audio?: number; subtitle?: number } = {}) =>
  router.push({ pathname: '/play/[id]', params: { id: item.Id, ...tracks } });

export function ProgressLine({ value }: { value: number }) {
  if (value <= 0) return null;
  return (
    <View style={styles.track}>
      <View style={[styles.fill, { width: `${Math.max(2, value * 100)}%` }]} />
    </View>
  );
}

export function PosterCard({ item, width }: { item: Item; width: number }) {
  const api = useApi();
  const detail = subtitle(item);
  return (
    <Pressable
      testID={`poster-${item.Name}`}
      accessibilityRole="button"
      accessibilityLabel={[heading(item), detail, item.UserData?.Played && 'watched'].filter(Boolean).join(', ')}
      onPress={() => openItem(item)}
      style={({ pressed }) => [{ width }, pressed && styles.pressed]}>
      <Artwork
        source={poster(api.session.serverUrl, item)}
        name={heading(item)}
        style={{ width, height: width * 1.5, borderRadius: 8 }}
      />
      <View style={styles.caption}>
        <Text variant="strong" numberOfLines={1} maxFontSizeMultiplier={1.35} style={styles.name}>
          {heading(item)}
        </Text>
        <View style={styles.meta}>
          <Text variant="small" color={colors.haze} numberOfLines={1} style={styles.shrink}>
            {detail}
          </Text>
          {item.UserData?.Played && <SymbolView name="checkmark" size={11} weight="bold" tintColor={colors.blue} />}
        </View>
      </View>
    </Pressable>
  );
}

const describe = (item: Item) =>
  [heading(item), subtitle(item), toWatch(item), item.UserData?.Played && 'watched'].filter(Boolean).join(', ');

/** Year, then what's left to watch, or a tick once there's nothing left. */
function Standing({ item }: { item: Item }) {
  const left = toWatch(item);
  return (
    <View style={styles.standing}>
      <Text variant="small" color={colors.haze}>
        {subtitle(item)}
      </Text>
      {item.UserData?.Played ? (
        <SymbolView name="checkmark" size={11} weight="bold" tintColor={colors.blue} />
      ) : left ? (
        <Text variant="small" color={colors.lilac}>
          {left}
        </Text>
      ) : null}
    </View>
  );
}

export function WideCard({ item, width }: { item: Item; width: number }) {
  const api = useApi();
  return (
    <Pressable
      testID={`wide-${item.Name}`}
      accessibilityRole="button"
      accessibilityLabel={describe(item)}
      onPress={() => openItem(item)}
      style={({ pressed }) => [{ width }, pressed && styles.pressed]}>
      <Artwork
        source={still(api.session.serverUrl, item, 1280)}
        name={heading(item)}
        style={{ width, height: (width * 9) / 16, borderRadius: 12 }}
      />
      <View style={styles.caption}>
        <Text variant="section" numberOfLines={1}>
          {heading(item)}
        </Text>
        <Standing item={item} />
      </View>
    </Pressable>
  );
}

export function ListRow({ item, width }: { item: Item; width: number }) {
  const api = useApi();
  return (
    <Pressable
      testID={`row-${item.Name}`}
      accessibilityRole="button"
      accessibilityLabel={describe(item)}
      onPress={() => openItem(item)}
      style={({ pressed }) => [styles.listRow, { width }, pressed && styles.pressed]}>
      <Artwork source={poster(api.session.serverUrl, item, 260)} name="" style={styles.thumb} />
      <View style={styles.listText}>
        <Text variant="strong" numberOfLines={2}>
          {heading(item)}
        </Text>
        <Standing item={item} />
        {item.Overview ? (
          <Text variant="small" color={colors.haze} numberOfLines={3}>
            {item.Overview}
          </Text>
        ) : null}
      </View>
    </Pressable>
  );
}

export function Row({ title, items }: { title: string; items?: Item[] }) {
  if (!items?.length) return null;
  return (
    <View style={styles.row}>
      <Text variant="section" style={styles.rowTitle}>
        {title}
      </Text>
      <FlatList
        horizontal
        data={items}
        keyExtractor={(item) => item.Id}
        renderItem={({ item }) => <PosterCard item={item} width={132} />}
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.rowContent}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  row: { gap: 12 },
  rowTitle: { paddingHorizontal: GUTTER },
  rowContent: { paddingHorizontal: GUTTER, gap: 14 },
  name: { fontSize: 14, lineHeight: 20 },
  caption: { paddingTop: 8 },
  meta: { flexDirection: 'row', alignItems: 'center', gap: 5, minHeight: 19 },
  standing: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 19 },
  listRow: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  thumb: { width: 80, height: 120, borderRadius: 8 },
  listText: { flex: 1, gap: 3 },
  shrink: { flexShrink: 1 },
  pressed: { opacity: 0.7 },
  track: { height: 4, marginTop: 5, borderRadius: 2, backgroundColor: 'rgba(241,243,251,0.22)', overflow: 'hidden' },
  fill: { height: 4, borderRadius: 2, backgroundColor: colors.purple },
});

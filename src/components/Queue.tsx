import * as Haptics from 'expo-haptics';
import { useRef, useState } from 'react';
import { Pressable, StyleSheet, View, useWindowDimensions, type FlatList } from 'react-native';
import Animated, {
  Extrapolation,
  FadeIn,
  interpolate,
  useAnimatedReaction,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  type SharedValue,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { heading, progress, subtitle } from '@/lib/format';
import { poster } from '@/lib/images';
import { useApi } from '@/lib/session';
import type { Item } from '@/lib/types';
import { GUTTER, colors } from '@/theme';

import { Artwork } from './Artwork';
import { openItem, play } from './Cards';
import { Text } from './Text';
import { Ticket } from './Ticket';

/** As wide as the margin, so a poster that has left the line is fully off screen. */
const GAP = GUTTER;
const WAITING_SCALE = 0.84;

/** Posters standing in line. Whichever is at the front gets the ticket. */
export function Queue({ items }: { items: Item[] }) {
  const { width, height } = useWindowDimensions();
  const list = useRef<FlatList<Item>>(null);
  const [front, setFront] = useState(0);
  const offset = useSharedValue(0);

  // Limited by height too, so the ticket stays on screen on small phones.
  const cardWidth = Math.round(Math.min(width * 0.58, height * 0.27));
  const step = cardWidth + GAP;
  const last = items.length - 1;

  const onScroll = useAnimatedScrollHandler((event) => {
    offset.value = event.contentOffset.x;
  });
  const moveUp = (index: number) => {
    setFront(index);
    void Haptics.selectionAsync();
  };
  useAnimatedReaction(
    () => Math.min(last, Math.max(0, Math.round(offset.value / step))),
    (index, previous) => {
      if (previous !== null && index !== previous) scheduleOnRN(moveUp, index);
    },
    [last, step],
  );

  const item = items[Math.min(front, last)];
  return (
    <View>
      <Animated.FlatList
        ref={list}
        testID="queue"
        horizontal
        data={items}
        keyExtractor={(entry) => entry.Id}
        renderItem={({ item: entry, index }) => (
          <Card
            item={entry}
            index={index}
            width={cardWidth}
            step={step}
            offset={offset}
            onPress={() =>
              index === front ? openItem(entry) : list.current?.scrollToOffset({ offset: index * step, animated: true })
            }
          />
        )}
        onScroll={onScroll}
        scrollEventThrottle={16}
        snapToInterval={step}
        decelerationRate="fast"
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ gap: GAP, paddingBottom: 9, paddingLeft: GUTTER, paddingRight: width - GUTTER - cardWidth }}
      />
      <Animated.View key={item.Id} entering={FadeIn.duration(140)} style={styles.caption}>
        <Pressable accessibilityRole="button" accessibilityHint="Opens the details" onPress={() => openItem(item)}>
          {/* One line each, so the ticket stays put under the thumb while swiping. */}
          <Text variant="title" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>
            {heading(item)}
          </Text>
          <Text variant="small" color={colors.haze} numberOfLines={1}>
            {subtitle(item) || ' '}
          </Text>
        </Pressable>
      </Animated.View>
      <View style={styles.ticket}>
        <Ticket item={item} onPress={() => play(item)} />
      </View>
    </View>
  );
}

interface CardProps {
  item: Item;
  index: number;
  width: number;
  step: number;
  offset: SharedValue<number>;
  onPress: () => void;
}

function Card({ item, index, width, step, offset, onPress }: CardProps) {
  const api = useApi();
  const reducedMotion = useReducedMotion();
  const seen = progress(item);
  const standing = useAnimatedStyle(() => {
    const place = index - offset.value / step;
    return {
      opacity: interpolate(place, [-1, 0, 1], [0, 1, 0.64], Extrapolation.CLAMP),
      transform: [{ scale: reducedMotion ? 1 : interpolate(place, [0, 1], [1, WAITING_SCALE], Extrapolation.CLAMP) }],
    };
  });
  return (
    <Animated.View style={[{ width }, styles.card, standing]}>
      <Pressable
        testID={`queue-${index}`}
        accessibilityRole="button"
        accessibilityLabel={[heading(item), subtitle(item)].filter(Boolean).join(', ')}
        accessibilityHint="Brings this title to the front, or opens its details if it’s already there"
        onPress={onPress}
        style={({ pressed }) => pressed && styles.pressed}>
        <Artwork
          source={poster(api.session.serverUrl, item, 720)}
          name={heading(item)}
          priority={index === 0 ? 'high' : 'normal'}
          style={{ width, height: width * 1.5, borderRadius: 12 }}
        />
        {seen > 0 && (
          <View style={styles.track}>
            <View style={[styles.seen, { width: `${Math.max(2, seen * 100)}%` }]} />
          </View>
        )}
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  card: { transformOrigin: 'left bottom' },
  pressed: { opacity: 0.8 },
  // Hangs below the poster, outside its box, so every poster in line stands on the same edge.
  track: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: -9,
    height: 3,
    borderRadius: 1.5,
    overflow: 'hidden',
    backgroundColor: 'rgba(241,243,251,0.2)',
  },
  seen: { height: 3, borderRadius: 1.5, backgroundColor: colors.blue },
  caption: { paddingHorizontal: GUTTER, paddingTop: 12 },
  ticket: { paddingHorizontal: GUTTER, paddingTop: 14 },
});

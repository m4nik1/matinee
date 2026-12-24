import { SymbolView } from 'expo-symbols';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withSpring } from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';

import { duration, heading, progress, remaining, seconds, subtitle, timeOfDay } from '@/lib/format';
import type { Item } from '@/lib/types';
import { colors, fonts } from '@/theme';

import { Text } from './Text';

const HEIGHT = 66;
const STUB = 120;
const CORNER = 12;
const NOTCH = 7;
const HOLE = 2;
const HOLES = 5;
/** How far the ticket grows with the reader's text size before its two halves run out of room. */
const MAX_SCALE = 1.35;

/** The torn side: a notch at each end with half-round perforations between, drawn top to bottom. */
function perforation(x: number, height: number, side: 1 | -1) {
  const sweep = side === 1 ? 0 : 1;
  const gap = (height - NOTCH * 2) / HOLES;
  let path = `L ${x - side * NOTCH} 0 A ${NOTCH} ${NOTCH} 0 0 ${sweep} ${x} ${NOTCH} `;
  for (let i = 0; i < HOLES; i++) {
    const middle = NOTCH + gap * (i + 0.5);
    path += `L ${x} ${middle - HOLE} A ${HOLE} ${HOLE} 0 0 ${sweep} ${x} ${middle + HOLE} `;
  }
  return `${path}L ${x} ${height - NOTCH} A ${NOTCH} ${NOTCH} 0 0 ${sweep} ${x - side * NOTCH} ${height} `;
}

const mainPath = (w: number, height: number) =>
  `M ${CORNER} 0 ${perforation(w, height, 1)}L ${CORNER} ${height} A ${CORNER} ${CORNER} 0 0 1 0 ${height - CORNER} L 0 ${CORNER} A ${CORNER} ${CORNER} 0 0 1 ${CORNER} 0 Z`;

const stubPath = (w: number, height: number) =>
  `M ${w - CORNER} 0 ${perforation(0, height, -1)}L ${w - CORNER} ${height} A ${CORNER} ${CORNER} 0 0 0 ${w} ${height - CORNER} L ${w} ${CORNER} A ${CORNER} ${CORNER} 0 0 0 ${w - CORNER} 0 Z`;

/** The stub's three straight sides, half a point in so the hairline isn't cut off. The torn side stays bare. */
const stubEdge = (w: number, height: number) => {
  const curve = CORNER - 0.5;
  return `M ${NOTCH} 0.5 L ${w - CORNER} 0.5 A ${curve} ${curve} 0 0 1 ${w - 0.5} ${CORNER} L ${w - 0.5} ${height - CORNER} A ${curve} ${curve} 0 0 1 ${w - CORNER} ${height - 0.5} L ${NOTCH} ${height - 0.5}`;
};

function useNow() {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);
  return now;
}

interface Props {
  item: Item;
  onPress: () => void;
}

/** Admit one: plays the title, and the stub says when it will be over. */
export function Ticket({ item, onPress }: Props) {
  const [width, setWidth] = useState(0);
  const now = useNow();
  const scale = Math.min(MAX_SCALE, Math.max(1, useWindowDimensions().fontScale));
  const height = Math.round(HEIGHT * scale);
  // Widens at half the pace of the text, so the action keeps its room on narrow phones.
  const stubWidth = Math.round(STUB * (1 + (scale - 1) / 2));
  const reducedMotion = useReducedMotion();
  const tear = useSharedValue(0);
  const stubStyle = useAnimatedStyle(() => ({
    transformOrigin: [0, height, 0],
    transform: [{ translateX: tear.get() * 4 }, { rotate: `${tear.get() * 5}deg` }],
  }));

  const resuming = progress(item) > 0;
  const left = remaining(item) || seconds(item.RunTimeTicks);
  const ends = timeOfDay(new Date(now + left * 1000));
  const action = resuming ? 'Resume' : 'Play';
  /** Some files have no known length, and then there is no ending to promise. */
  const timed = left > 0;
  const detail = resuming ? `${duration(left)} left` : duration(left);
  const name = item.Type === 'Episode' ? `${heading(item)}, ${subtitle(item)}` : item.Name;
  const mainWidth = Math.max(0, width - (timed ? stubWidth : 0));
  // Large text on a narrow phone: the words matter more than the symbol beside them.
  const tight = timed && mainWidth < 150 * scale;
  const pull = (to: number) => {
    if (!reducedMotion) tear.set(withSpring(to, { damping: 16, stiffness: 260 }));
  };

  return (
    <Pressable
      testID="ticket"
      accessibilityRole="button"
      accessibilityLabel={timed ? `${action} ${name}, ${detail}, ends at ${ends}` : `${action} ${name}`}
      onPress={onPress}
      onPressIn={() => pull(1)}
      onPressOut={() => pull(0)}
      onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
      style={({ pressed }) => [styles.ticket, { height }, pressed && (reducedMotion || !timed) && styles.pressed]}>
      {width > 0 && (
        <>
          <View style={{ width: mainWidth }}>
            {timed ? (
              <Svg width={mainWidth} height={height} style={StyleSheet.absoluteFill}>
                <Path d={mainPath(mainWidth, height)} fill={colors.blue} />
              </Svg>
            ) : (
              <View style={[StyleSheet.absoluteFill, styles.whole]} />
            )}
            <View style={styles.main}>
              {!tight && <SymbolView name="play.fill" size={21} tintColor={colors.navy} />}
              <View style={styles.words}>
                <Text color={colors.navy} maxFontSizeMultiplier={MAX_SCALE} numberOfLines={1} adjustsFontSizeToFit style={styles.action}>
                  {action}
                </Text>
                {timed && (
                  <Text variant="small" color={colors.navy} maxFontSizeMultiplier={MAX_SCALE} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8} style={styles.tight}>
                    {detail}
                  </Text>
                )}
              </View>
            </View>
          </View>
          {timed && (
            <Animated.View style={[styles.stub, { width: stubWidth, height }, stubStyle]}>
              <Svg width={stubWidth} height={height} style={StyleSheet.absoluteFill}>
                <Path d={stubPath(stubWidth, height)} fill={colors.twilight} />
                <Path d={stubEdge(stubWidth, height)} fill="none" stroke="rgba(241,243,251,0.18)" strokeWidth={1} />
              </Svg>
              <Text variant="small" color={colors.lilac} maxFontSizeMultiplier={MAX_SCALE} numberOfLines={1} style={styles.tight}>
                Ends
              </Text>
              <Text maxFontSizeMultiplier={MAX_SCALE} style={styles.time} numberOfLines={1} adjustsFontSizeToFit>
                {ends}
              </Text>
            </Animated.View>
          )}
        </>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  ticket: { flexDirection: 'row' },
  pressed: { opacity: 0.8 },
  whole: { borderRadius: CORNER, backgroundColor: colors.blue },
  main: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 14, paddingLeft: 20, paddingRight: 14 },
  words: { flexShrink: 1 },
  stub: { justifyContent: 'center', paddingLeft: 21, paddingRight: 8 },
  action: { fontFamily: fonts.title, fontSize: 19, lineHeight: 24 },
  time: { fontFamily: fonts.title, fontSize: 17, lineHeight: 23, fontVariant: ['tabular-nums'] },
  tight: { lineHeight: 17, fontVariant: ['tabular-nums'] },
});

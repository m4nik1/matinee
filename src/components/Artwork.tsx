import { Image } from 'expo-image';
import { useState } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import type { Artwork as Source } from '@/lib/images';
import { colors } from '@/theme';

import { Text } from './Text';

interface Props {
  source: Source | null;
  /** Shown when the server has no image, or it won't load. */
  name: string;
  style?: StyleProp<ViewStyle>;
  priority?: 'low' | 'normal' | 'high';
}

export function Artwork({ source, name, style, priority }: Props) {
  const [broken, setBroken] = useState<string>();
  return (
    <View style={[styles.frame, style]}>
      {source && source.uri !== broken ? (
        <Image
          source={{ uri: source.uri }}
          placeholder={source.blurhash ? { blurhash: source.blurhash } : undefined}
          contentFit="cover"
          placeholderContentFit="cover"
          transition={180}
          priority={priority}
          recyclingKey={source.uri}
          onError={() => setBroken(source.uri)}
          accessible={false}
          style={StyleSheet.absoluteFill}
        />
      ) : (
        <Text variant="strong" color={colors.haze} numberOfLines={3} style={styles.name}>
          {name}
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  frame: {
    overflow: 'hidden',
    borderCurve: 'continuous',
    // Keeps dark pictures from melting into the navy behind them.
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(241,243,251,0.12)',
    backgroundColor: colors.dusk,
    justifyContent: 'flex-end',
  },
  name: { padding: 10 },
});

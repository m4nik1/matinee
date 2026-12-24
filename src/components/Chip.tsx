import { SymbolView, type SymbolViewProps } from 'expo-symbols';
import { Pressable, StyleSheet } from 'react-native';

import { colors } from '@/theme';

import { Text } from './Text';

interface Props {
  label: string;
  selected?: boolean;
  icon?: SymbolViewProps['name'];
  onPress: () => void;
}

export function Chip({ label, selected, icon, onPress }: Props) {
  const ink = selected ? colors.navy : colors.light;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected }}
      onPress={onPress}
      style={({ pressed }) => [styles.chip, selected && styles.selected, pressed && styles.pressed]}>
      {icon && <SymbolView name={icon} size={15} tintColor={ink} />}
      <Text variant="strong" color={ink}>
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  chip: {
    minHeight: 44,
    paddingHorizontal: 15,
    borderRadius: 22,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    backgroundColor: 'rgba(241,243,251,0.13)',
  },
  selected: { backgroundColor: colors.blue },
  pressed: { opacity: 0.7 },
});

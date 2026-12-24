import { SymbolView } from 'expo-symbols';
import { StyleSheet, TextInput, View } from 'react-native';

import { GUTTER, colors, fonts } from '@/theme';

interface Props {
  value: string;
  onChangeText: (text: string) => void;
  placeholder: string;
  accessibilityLabel: string;
  testID?: string;
}

export function SearchField({ value, onChangeText, placeholder, accessibilityLabel, testID }: Props) {
  return (
    <View style={styles.box}>
      <SymbolView name="magnifyingglass" size={19} tintColor={colors.haze} />
      <TextInput
        testID={testID}
        accessibilityLabel={accessibilityLabel}
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor="#8592BC"
        selectionColor={colors.blue}
        autoCorrect={false}
        clearButtonMode="while-editing"
        returnKeyType="search"
        keyboardAppearance="dark"
        style={styles.input}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    marginHorizontal: GUTTER,
    height: 52,
    borderRadius: 9,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: colors.dusk,
  },
  input: { flex: 1, height: 52, color: colors.light, fontFamily: fonts.body, fontSize: 16 },
});

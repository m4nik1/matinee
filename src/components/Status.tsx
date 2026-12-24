import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';

import { colors } from '@/theme';

import { Text } from './Text';

export function Loading() {
  return (
    <View style={styles.center}>
      <ActivityIndicator color={colors.blue} accessibilityLabel="Loading" />
    </View>
  );
}

interface NoticeProps {
  title: string;
  message: string;
  action?: string;
  onAction?: () => void;
}

export function Notice({ title, message, action, onAction }: NoticeProps) {
  return (
    <View style={styles.center}>
      <Text variant="title">{title}</Text>
      <Text color={colors.haze}>{message}</Text>
      {action && <Button label={action} onPress={onAction} />}
    </View>
  );
}

interface ButtonProps {
  label: string;
  onPress?: () => void;
  quiet?: boolean;
  busy?: boolean;
  disabled?: boolean;
}

export function Button({ label, onPress, quiet, busy, disabled }: ButtonProps) {
  const ink = quiet ? colors.light : colors.navy;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: disabled || busy, busy }}
      disabled={disabled || busy}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        { backgroundColor: quiet ? 'rgba(241,243,251,0.14)' : colors.blue },
        (pressed || disabled) && styles.dim,
      ]}>
      {busy ? <ActivityIndicator color={ink} /> : <Text variant="strong" color={ink}>{label}</Text>}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, justifyContent: 'center', padding: 28, gap: 12 },
  button: { minHeight: 50, borderRadius: 9, paddingHorizontal: 20, alignItems: 'center', justifyContent: 'center', alignSelf: 'stretch' },
  dim: { opacity: 0.6 },
});

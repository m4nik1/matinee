import { deviceCodecs } from 'device-codecs';
import { SymbolView } from 'expo-symbols';
import { ActionSheetIOS, Alert, Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { ServerMenu } from '@/components/ServerMenu';
import { Button } from '@/components/Status';
import { Text } from '@/components/Text';
import { APP_VERSION } from '@/lib/api';
import { QUALITIES, useQuality } from '@/lib/quality';
import { useSession } from '@/lib/session';
import { GUTTER, colors } from '@/theme';

const formats = ['H.264', deviceCodecs.hevc && 'HEVC', deviceCodecs.av1 && 'AV1', deviceCodecs.hdr && 'HDR'].filter(Boolean).join(', ');

export default function Settings() {
  const { api, signOut } = useSession();
  const { label, setBitrate } = useQuality();
  if (!api) return null;

  const chooseQuality = () =>
    ActionSheetIOS.showActionSheetWithOptions(
      {
        title: 'Streaming quality',
        message: 'Lower it if videos stall away from home.',
        options: [...QUALITIES.map((quality) => quality.label), 'Cancel'],
        cancelButtonIndex: QUALITIES.length,
        userInterfaceStyle: 'dark',
      },
      (index) => QUALITIES[index] && setBitrate(QUALITIES[index].bitrate),
    );

  const confirmSignOut = () =>
    Alert.alert('Sign out?', `You’ll need your password to use ${api.session.serverName} again.`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Sign out', style: 'destructive', onPress: signOut },
    ]);

  return (
    <ScrollView contentInsetAdjustmentBehavior="automatic" style={{ backgroundColor: colors.navy }} contentContainerStyle={styles.content}>
      <Text variant="display">Settings</Text>
      <View>
        <Line label="Streaming quality" value={label} onPress={chooseQuality} />
        <Line label="Plays without conversion" value={formats} />
        <Line label="Signed in as" value={api.session.userName} />
        <View style={styles.line}>
          <Text>Server</Text>
          <ServerMenu />
        </View>
        <Line label="Address" value={api.session.serverUrl.replace(/^https?:\/\//, '')} />
        <Line label="Matinee version" value={APP_VERSION} />
      </View>
      <Button quiet label="Sign out" onPress={confirmSignOut} />
    </ScrollView>
  );
}

function Line({ label, value, onPress }: { label: string; value: string; onPress?: () => void }) {
  return (
    <Pressable
      disabled={!onPress}
      onPress={onPress}
      accessible
      accessibilityRole={onPress ? 'button' : 'text'}
      accessibilityLabel={`${label}, ${value}`}
      style={({ pressed }) => [styles.line, pressed && { opacity: 0.7 }]}>
      <Text>{label}</Text>
      <View style={styles.value}>
        <Text color={onPress ? colors.blue : colors.haze} numberOfLines={1} style={styles.valueText}>
          {value}
        </Text>
        {onPress && <SymbolView name="chevron.up.chevron.down" size={13} tintColor={colors.blue} />}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  content: { padding: GUTTER, paddingBottom: 120, gap: 22 },
  line: { minHeight: 54, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 20 },
  value: { flexShrink: 1, flexDirection: 'row', alignItems: 'center', gap: 6 },
  valueText: { flexShrink: 1 },
});

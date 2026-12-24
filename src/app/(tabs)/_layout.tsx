import { NativeTabs } from 'expo-router/native-tabs';
import { useEffect, useState } from 'react';

import { colors, fonts } from '@/theme';

export default function TabLayout() {
  // iOS 26 can clip the labels on the first layout of a cold start. Each change of style makes it measure
  // again: once right away, and once more after launch has settled in case the first was too early.
  const [fontSize, setFontSize] = useState<number>();
  useEffect(() => {
    const timers = [setTimeout(() => setFontSize(10), 100), setTimeout(() => setFontSize(10.1), 800)];
    return () => timers.forEach(clearTimeout);
  }, []);
  return (
    <NativeTabs tintColor={colors.blue} labelStyle={fontSize ? { fontFamily: fonts.strong, fontSize } : undefined}>
      <NativeTabs.Trigger name="index">
        <NativeTabs.Trigger.Icon sf={{ default: 'house', selected: 'house.fill' }} />
        <NativeTabs.Trigger.Label>Home</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="library">
        <NativeTabs.Trigger.Icon sf={{ default: 'film.stack', selected: 'film.stack.fill' }} />
        <NativeTabs.Trigger.Label>Library</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="search">
        <NativeTabs.Trigger.Icon sf="magnifyingglass" />
        <NativeTabs.Trigger.Label>Search</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="settings">
        <NativeTabs.Trigger.Icon sf={{ default: 'gearshape', selected: 'gearshape.fill' }} />
        <NativeTabs.Trigger.Label>Settings</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
    </NativeTabs>
  );
}

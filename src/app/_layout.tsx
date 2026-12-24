import { DarkTheme, Stack, ThemeProvider } from 'expo-router';
import * as ScreenOrientation from 'expo-screen-orientation';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import { SessionProvider, useSession } from '@/lib/session';
import { colors } from '@/theme';

const theme = {
  ...DarkTheme,
  colors: { ...DarkTheme.colors, background: colors.navy, card: colors.navy, text: colors.light, primary: colors.blue },
};

export default function RootLayout() {
  useEffect(() => {
    void ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.PORTRAIT_UP);
  }, []);
  return (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: colors.navy }}>
      <ThemeProvider value={theme}>
        <SessionProvider>
          <StatusBar style="light" />
          <Screens />
        </SessionProvider>
      </ThemeProvider>
    </GestureHandlerRootView>
  );
}

function Screens() {
  const { api } = useSession();
  return (
    <Stack
      screenOptions={{
        headerTransparent: true,
        headerTitle: '',
        headerTintColor: colors.light,
        headerBackButtonDisplayMode: 'minimal',
      }}>
      <Stack.Protected guard={!!api}>
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="item/[id]" />
        <Stack.Screen name="folder/[id]" />
        <Stack.Screen name="add-server" options={{ headerShown: false, presentation: 'modal' }} />
        <Stack.Screen
          name="play/[id]"
          options={{
            headerShown: false,
            presentation: 'fullScreenModal',
            animation: 'fade',
            autoHideHomeIndicator: true,
            statusBarHidden: true,
          }}
        />
      </Stack.Protected>
      <Stack.Protected guard={!api}>
        <Stack.Screen name="sign-in" options={{ headerShown: false, animation: 'fade' }} />
      </Stack.Protected>
    </Stack>
  );
}

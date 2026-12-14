import * as LocalAuthentication from 'expo-local-authentication';
import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, AppState, Platform, StyleSheet, useColorScheme, View } from 'react-native';
import { Button, T } from '../components/ui';
import { useEventStream } from '../lib/events';
import { registerForPush, useNotificationRouting } from '../lib/push';
import { SessionProvider, useSession } from '../lib/session';
import { getItem, keys } from '../lib/storage';
import { usePalette } from '../lib/theme';

export default function RootLayout() {
  return (
    <SessionProvider>
      <Root />
    </SessionProvider>
  );
}

function Root() {
  const { ready, session, api } = useSession();
  const scheme = useColorScheme();
  const p = usePalette();
  const signedIn = !!session && !!api;

  useEventStream();
  useNotificationRouting(signedIn);

  useEffect(() => {
    if (api) registerForPush(api).catch((e) => console.log('[push] registration failed', e));
  }, [api]);

  if (!ready) {
    return (
      <View style={[styles.center, { backgroundColor: p.bg }]}>
        <ActivityIndicator />
      </View>
    );
  }

  const base = scheme === 'dark' ? DarkTheme : DefaultTheme;
  const theme = { ...base, colors: { ...base.colors, primary: p.accent, background: p.bg, card: p.card, text: p.text, border: p.border } };

  return (
    <ThemeProvider value={theme}>
      <StatusBar style="auto" />
      <Stack screenOptions={{ headerBackButtonDisplayMode: 'minimal' }}>
        <Stack.Protected guard={!signedIn}>
          <Stack.Screen name="connect" options={{ headerShown: false }} />
        </Stack.Protected>
        <Stack.Protected guard={signedIn}>
          <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
          <Stack.Screen name="thread/[id]" options={{ title: 'Agent' }} />
          <Stack.Screen name="routine/[id]" options={{ title: 'Routine', presentation: 'modal' }} />
          <Stack.Screen name="settings" options={{ title: 'Settings', presentation: 'modal' }} />
        </Stack.Protected>
      </Stack>
      {signedIn ? <BiometricLock /> : null}
    </ThemeProvider>
  );
}

/** Optional Face ID / fingerprint lock when the app comes back to the foreground. */
function BiometricLock() {
  const p = usePalette();
  const [locked, setLocked] = useState(false);
  const enabled = useRef(false);

  const unlock = async () => {
    const r = await LocalAuthentication.authenticateAsync({ promptMessage: 'Unlock your agent' });
    if (r.success) setLocked(false);
  };

  useEffect(() => {
    if (Platform.OS === 'web') return;
    let mounted = true;
    getItem<boolean>(keys.biometric).then((on) => {
      enabled.current = !!on;
      if (on && mounted) {
        setLocked(true);
        unlock();
      }
    });
    const sub = AppState.addEventListener('change', async (state) => {
      if (state === 'background') {
        enabled.current = !!(await getItem<boolean>(keys.biometric));
        if (enabled.current) setLocked(true);
      } else if (state === 'active' && enabled.current) {
        unlock();
      }
    });
    return () => {
      mounted = false;
      sub.remove();
    };
  }, []);

  if (!locked) return null;
  return (
    <View style={[StyleSheet.absoluteFill, styles.center, { backgroundColor: p.bg, gap: 16 }]}>
      <T size={20} weight="600">Locked</T>
      <Button title="Unlock" onPress={unlock} />
    </View>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
});

import { useEffect } from 'react';
import { StatusBar, setStatusBarStyle } from 'expo-status-bar';
import * as SplashScreen from 'expo-splash-screen';
import { View } from 'react-native';
import { DarkTheme, DefaultTheme, Stack, ThemeProvider, useRouter } from 'expo-router';
import { QueryClientProvider } from '@tanstack/react-query';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { KeyboardProvider } from 'react-native-keyboard-controller';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AppThemeProvider, useColors } from '@/theme';
import { queryClient, refreshAll } from '@/lib/query';
import { SessionProvider, useSession } from '@/lib/session';
import { listen } from '@/lib/push';
import { resolveLink } from '@/lib/links';
import { api } from '@/lib/api';
import { OverlayProvider } from '@/ui';
import { Gate, blockOf } from '@/screens/gate';
import { Lock } from '@/screens/lock';

export { ErrorBoundary } from '@/screens/crash';

SplashScreen.preventAutoHideAsync().catch(() => {});

const PAGES = [
  'list/[key]', 'task/[id]', 'project/[id]', 'lead/[id]', 'client/[id]', 'invoice/[id]', 'record/[key]/[id]', 'portal/project/[id]', 'portal/invoice/[id]',
  '+not-found', 'organizer', 'attendance', 'finance', 'settings', 'notifications', 'devices', 'news', 'web',
];

function Pages() {
  const c = useColors();
  const { phase, me, locked } = useSession();
  const router = useRouter();
  const blocked = phase === 'in' && me ? blockOf(me) : null;
  const open = phase === 'in' && !blocked;

  useEffect(() => { if (phase !== 'loading') SplashScreen.hideAsync().catch(() => {}); }, [phase]);
  // A session that never answers (no signal on first start) still gets a page.
  useEffect(() => { const t = setTimeout(() => SplashScreen.hideAsync().catch(() => {}), 2500); return () => clearTimeout(t); }, []);
  // When the phone changes theme with the app open, Android puts its own bar colours back a moment later.
  useEffect(() => { const t = setTimeout(() => setStatusBarStyle(c.dark ? 'light' : 'dark'), 400); return () => clearTimeout(t); }, [c.dark]);
  useEffect(() => {
    if (!open || locked) return;
    return listen((link, id) => {
      if (id) api.patch(`/api/notifications/${id}`).then(() => refreshAll('/api/notifications', '/api/mobile')).catch(() => {});
      const to = resolveLink(link);
      if (to && to !== '/') router.push(to as any);
    });
  }, [open, locked, router]);

  const nav = { ...(c.dark ? DarkTheme : DefaultTheme), colors: { ...(c.dark ? DarkTheme : DefaultTheme).colors, background: c.bg, card: c.bg, text: c.text, border: c.line, primary: c.text } };
  return (
    <ThemeProvider value={nav}>
      <StatusBar style={c.dark ? 'light' : 'dark'} />
      <View style={{ flex: 1, backgroundColor: c.bg }}>
        {/* Behind the lock nothing is read out or reachable by a keyboard. */}
        <View style={{ flex: 1 }} importantForAccessibility={locked && phase === 'in' ? 'no-hide-descendants' : 'auto'}>
        {phase === 'loading' || blocked ? <Gate block={blocked} /> : (
          <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: c.bg }, animation: 'ios_from_right', animationDuration: 260 }}>
            <Stack.Protected guard={open}>
              <Stack.Screen name="(tabs)" options={{ animation: 'fade' }} />
              <Stack.Screen name="search" options={{ animation: 'fade_from_bottom' }} />
              <Stack.Screen name="scan" options={{ animation: 'fade_from_bottom' }} />
              <Stack.Screen name="form/[key]" options={{ animation: 'slide_from_bottom' }} />
              <Stack.Screen name="broadcast" options={{ animation: 'slide_from_bottom' }} />
              {/* A route left out here would open without signing in. scripts/check-routes.mjs looks for that. */}
              {PAGES.map((name) => <Stack.Screen key={name} name={name} />)}
            </Stack.Protected>
            <Stack.Protected guard={phase === 'out'}>
              <Stack.Screen name="sign-in" options={{ animation: 'fade' }} />
            </Stack.Protected>
          </Stack>
        )}
        </View>
        {locked && phase === 'in' && <Lock />}
      </View>
    </ThemeProvider>
  );
}

export default function Root() {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <KeyboardProvider>
          <AppThemeProvider>
            <QueryClientProvider client={queryClient}>
              <SessionProvider>
                <OverlayProvider><Pages /></OverlayProvider>
              </SessionProvider>
            </QueryClientProvider>
          </AppThemeProvider>
        </KeyboardProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

import { useCallback, useEffect } from 'react';
import { BackHandler } from 'react-native';
import Animated, { FadeOut, useSharedValue, withTiming } from 'react-native-reanimated';
import { Fingerprint } from 'lucide-react-native';
import { ease, useColors } from '@/theme';
import { useSession } from '@/lib/session';
import { Button, Mark, T, useOverlay } from '@/ui';

/** Covers the app until the phone recognises its owner; then the mark locks and it clears. */
export function Lock() {
  const c = useColors();
  const { unlock, me, signOut } = useSession();
  const { ask: sure } = useOverlay();
  const apart = useSharedValue(0.5);
  const ask = useCallback(async () => {
    const ok = await unlock();
    apart.value = withTiming(ok ? 0 : 0.5, { duration: 200, easing: ease });
  }, [unlock, apart]);
  useEffect(() => { ask(); const sub = BackHandler.addEventListener('hardwareBackPress', () => { BackHandler.exitApp(); return true; }); return () => sub.remove(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <Animated.View exiting={FadeOut.duration(220).delay(120)} accessibilityViewIsModal style={{ position: 'absolute', inset: 0, backgroundColor: c.bg, alignItems: 'center', justifyContent: 'center', gap: 28, zIndex: 50 }}>
      <Mark size={84} apart={apart} />
      <T v="heading">{me?.user.name}</T>
      <Button label="Unlock" icon={Fingerprint} onPress={ask} style={{ minWidth: 160 }} />
      {/* The way back in when the phone's own PIN or fingerprint is gone. */}
      <Button label="Sign out" kind="ghost" onPress={async () => { if (await sure({ title: 'Sign out?', yes: 'Sign out', danger: true })) signOut(); }} style={{ position: 'absolute', bottom: 40 }} />
    </Animated.View>
  );
}

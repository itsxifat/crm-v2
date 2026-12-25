import { useEffect, useState, type ComponentProps } from 'react';
import { View } from 'react-native';
import { Tabs } from 'expo-router/js-tabs';
import Animated, { useAnimatedStyle, useSharedValue } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Bell, Briefcase, FileText, FolderOpen, House, Inbox, LayoutGrid, Menu, Sun, type LucideIcon } from 'lucide-react-native';
import { toSpring, useColors, useReducedMotion } from '@/theme';
import { tick } from '@/lib/haptics';
import { useMe } from '@/lib/session';
import { useGet } from '@/lib/query';
import { Press, T } from '@/ui';

type Tab = { label: string; icon: LucideIcon };
const LOOK: Record<string, Record<string, Tab>> = {
  STAFF: { index: { label: 'Today', icon: Sun }, work: { label: 'Work', icon: Briefcase }, inbox: { label: 'Inbox', icon: Inbox }, more: { label: 'Everything', icon: LayoutGrid } },
  CLIENT: { index: { label: 'Home', icon: House }, work: { label: 'Projects', icon: FolderOpen }, inbox: { label: 'Invoices', icon: FileText }, more: { label: 'More', icon: Menu } },
  FREELANCER: { index: { label: 'Home', icon: House }, work: { label: 'Projects', icon: FolderOpen }, inbox: { label: 'News', icon: Bell }, more: { label: 'More', icon: Menu } },
  VENDOR: { index: { label: 'Projects', icon: FolderOpen }, inbox: { label: 'News', icon: Bell }, more: { label: 'More', icon: Menu } },
};
export const lookOf = (role: string) => LOOK[role] ?? LOOK.STAFF!;

type BarProps = Parameters<NonNullable<ComponentProps<typeof Tabs>['tabBar']>>[0];
function Bar({ state, emitter, navigateToTab }: BarProps) {
  const c = useColors();
  const inset = useSafeAreaInsets();
  const reduced = useReducedMotion();
  const me = useMe();
  const look = lookOf(me.user.role);
  const staff = look === LOOK.STAFF;
  const home = useGet(staff ? '/api/mobile/home' : null);
  const waiting = staff ? (home.data?.data.approvals ?? 0) + (home.data?.data.unread ?? me.unread) : me.user.role === 'CLIENT' ? 0 : me.unread;
  const tabs = state.routes.filter((r) => look[r.name]);
  const active = Math.max(0, tabs.findIndex((r) => r.key === state.routes[state.index]?.key));
  const [w, setW] = useState(0);
  const each = w / tabs.length;
  const x = useSharedValue(active);
  useEffect(() => { x.value = toSpring(active, 'slide', reduced); }, [active, x, reduced]);
  // The pill stretches towards where it is going, then settles.
  const pill = useAnimatedStyle(() => {
    const off = Math.min(1, Math.abs(x.value - active));
    return { transform: [{ translateX: x.value * each + (each - 60) / 2 }, { scaleX: 1 + off * (1 - off) * 1.1 }, { scaleY: 1 - off * (1 - off) * 0.5 }] };
  });
  return (
    <View style={{ backgroundColor: c.bg, borderTopWidth: 1, borderTopColor: c.line, paddingBottom: inset.bottom, paddingTop: 7 }}>
      <View onLayout={(e) => setW(e.nativeEvent.layout.width)} accessibilityRole="tablist" style={{ flexDirection: 'row' }}>
        {!!w && <Animated.View style={[{ position: 'absolute', top: 0, left: 0, width: 60, height: 32, borderRadius: 16, backgroundColor: c.primary }, pill]} />}
        {tabs.map((r, i) => {
          const on = i === active, { icon: Icon, label } = look[r.name]!;
          const news = r.name === 'inbox' && waiting > 0;
          return (
            <Press key={r.key} scale={0.92} accessibilityRole="tab" accessibilityState={{ selected: on }} accessibilityLabel={news ? `${label}, ${waiting} new` : label}
              onPress={() => {
                const e = emitter.emit({ type: 'tabPress', target: r.key, canPreventDefault: true });
                if (!on && !e.defaultPrevented) { tick(); navigateToTab(r.key); }
              }}
              style={{ flex: 1, alignItems: 'center', minHeight: 54, gap: 4 }}>
              <View style={{ height: 32, width: 60, alignItems: 'center', justifyContent: 'center' }}>
                <Icon size={21} color={on ? c.onPrimary : c.muted} strokeWidth={on ? 2.2 : 1.9} />
                {news && <View style={{ position: 'absolute', top: 5, right: 16, width: 9, height: 9, borderRadius: 5, backgroundColor: c.tone.blue.solid, borderWidth: 1.5, borderColor: on ? c.primary : c.bg }} />}
              </View>
              <T v="small" maxFontSizeMultiplier={1.15} numberOfLines={1} tone={on ? 'text' : 'muted'} style={{ fontSize: 12, lineHeight: 16, fontWeight: on ? '600' : '500' }}>{label}</T>
            </Press>
          );
        })}
      </View>
    </View>
  );
}

export default function Layout() {
  const c = useColors();
  const reduced = useReducedMotion();
  return (
    <Tabs tabBar={(p) => <Bar {...p} />} screenOptions={{ headerShown: false, animation: reduced ? 'none' : 'shift', sceneStyle: { backgroundColor: c.bg } }}>
      <Tabs.Screen name="index" /><Tabs.Screen name="work" /><Tabs.Screen name="inbox" /><Tabs.Screen name="more" />
    </Tabs>
  );
}

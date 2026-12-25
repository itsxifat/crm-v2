import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { useRouter } from 'expo-router';
import { SearchX, Settings2 } from 'lucide-react-native';
import { space, useColors } from '@/theme';
import { useMe, useSession } from '@/lib/session';
import { routeOf, visibleModules, type Module } from '@/modules/catalogue';
import { Avatar, Empty, IconButton, Press, Rise, Screen, SearchField, T } from '@/ui';

/** Every module this person has, in a searchable grid. */
export function Everything() {
  const router = useRouter();
  const me = useMe();
  const { can } = useSession();
  const [q, setQ] = useState('');
  const groups = useMemo(() => visibleModules(can, me.modules), [can, me.modules]);
  const words = q.trim().toLowerCase();
  const shown = words ? [{ label: '', items: groups.flatMap((g) => g.items.filter((m) => `${m.label} ${g.label} ${m.words ?? ''}`.toLowerCase().includes(words))) }] : groups;
  let n = 0;
  return (
    <Screen title="Everything" back={false} right={<IconButton icon={Settings2} label="Settings" onPress={() => router.push('/settings')} />}>
      <Press fill onPress={() => router.push('/settings')} accessibilityLabel="Your account" style={{ flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: space.gutter, paddingVertical: 10, marginBottom: 10 }}>
        <Avatar name={me.user.name} uri={me.user.avatar} size={48} />
        <View style={{ flex: 1 }}><T v="strong">{me.user.name}</T><T v="small" tone="muted">{me.user.designation ?? me.company}</T></View>
      </Press>
      <View style={{ paddingHorizontal: space.gutter }}><SearchField value={q} onChange={setQ} placeholder="Find a page" /></View>
      {shown.map((g) => (
        <View key={g.label || 'found'} style={{ marginTop: 22 }}>
          {!!g.label && <T v="label" tone="muted" accessibilityRole="header" style={{ paddingHorizontal: space.gutter, marginBottom: 6 }}>{g.label}</T>}
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: 8 }}>{g.items.map((m) => <Tile key={m.key} m={m} i={n++} onPress={() => router.push(routeOf(m) as any)} />)}</View>
        </View>
      ))}
      {!!words && !shown[0]!.items.length && <Empty icon={SearchX} title="No page by that name" action="Search records" onAction={() => router.push(`/search?q=${encodeURIComponent(q)}` as any)} />}
    </Screen>
  );
}
function Tile({ m, i, onPress }: { m: Module; i: number; onPress: () => void }) {
  const c = useColors();
  return (
    <Rise i={Math.min(i, 9)} style={{ width: '33.33%' }}>
      <Press scale={0.92} haptic onPress={onPress} accessibilityLabel={m.label} style={{ alignItems: 'center', paddingVertical: 12, paddingHorizontal: 4, gap: 9 }}>
        <View style={{ width: 54, height: 54, borderRadius: 18, backgroundColor: c.subtle, alignItems: 'center', justifyContent: 'center' }}><m.icon size={23} color={c.text} strokeWidth={1.8} /></View>
        <T v="small" center numberOfLines={2} style={{ fontWeight: '500' }}>{m.label}</T>
      </Press>
    </Rise>
  );
}

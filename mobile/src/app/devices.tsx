import { View } from 'react-native';
import { LogOut, Smartphone } from 'lucide-react-native';
import { useColors } from '@/theme';
import { api, type Rec } from '@/lib/api';
import { useGet } from '@/lib/query';
import { ago, date } from '@/lib/format';
import { Divider, Group, IconButton, LoadError, Row, RowBones, Screen, useOverlay } from '@/ui';

export default function Devices() {
  const c = useColors();
  const query = useGet('/api/mobile/devices');
  const { ask, say } = useOverlay();
  const rows = query.data?.data as Rec[] | undefined;
  async function drop(d: Rec) {
    if (!(await ask({ title: `Sign out ${d.name}?`, yes: 'Sign out', danger: true }))) return;
    try { await api.del(`/api/mobile/devices/${d.id}`); say('Signed out'); query.refetch(); } catch (e) { say((e as Error).message, { bad: true }); }
  }
  return (
    <Screen title="Phones signed in" onRefresh={query.refetch}>
      {query.isError && !rows ? <LoadError error={query.error} retry={query.refetch} /> : !rows ? <RowBones n={3} /> : (
        <Group>{rows.map((d, i) => <View key={d.id}>{i > 0 && <Divider inset={54} />}<Row title={d.name} sub={d.current ? 'This phone' : `Last used ${ago(d.lastSeenAt)}, since ${date(d.signedInAt)}`} lead={<Smartphone size={21} color={d.current ? c.tone.blue.solid : c.text} strokeWidth={1.9} />} right={d.current ? undefined : <IconButton icon={LogOut} label={`Sign out ${d.name}`} size={19} tone={c.danger} onPress={() => drop(d)} />} /></View>)}</Group>
      )}
    </Screen>
  );
}

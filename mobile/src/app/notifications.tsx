import { View } from 'react-native';
import { Linking } from 'react-native';
import { space } from '@/theme';
import { api, type Rec } from '@/lib/api';
import { queryClient, useGet } from '@/lib/query';
import { useSession } from '@/lib/session';
import { Button, Divider, Group, LoadError, Row, RowBones, Screen, Section, TimeField, Toggle, useOverlay } from '@/ui';

const PATH = '/api/mobile/push/preferences';
const HINT: Record<string, string> = { work: 'Assignments, status changes, reviews', chat: 'Project messages and task comments', money: 'Requests, payments, receipts', calendar: 'Reminders 15 minutes before events' };

export default function Notifications() {
  const query = useGet(PATH);
  const { say } = useOverlay();
  const { me } = useSession();
  const p = query.data?.data as Rec | undefined;
  const staff = !['CLIENT', 'FREELANCER', 'VENDOR'].includes(me?.user.role);
  // The switch moves at once; the server's answer replaces it, or it moves back.
  async function save(change: Rec, look: Rec) {
    const before = query.data;
    queryClient.setQueryData([PATH], { data: { ...p, ...look } });
    try { queryClient.setQueryData([PATH], await api.put(PATH, change)); } catch (e) { queryClient.setQueryData([PATH], before); say((e as Error).message, { bad: true }); }
  }
  const toggle = (key: string) => {
    const muted: string[] = p!.muted.includes(key) ? p!.muted.filter((k: string) => k !== key) : [...p!.muted, key];
    save({ muted }, { muted, categories: p!.categories.map((x: Rec) => ({ ...x, on: !muted.includes(x.key) })) });
  };
  return (
    <Screen title="Notifications" onRefresh={query.refetch}>
      {query.isError && !p ? <LoadError error={query.error} retry={query.refetch} /> : !p ? <RowBones n={8} lead={false} /> : (
        <>
          <Group>{p.categories.filter((x: Rec) => staff || ['work', 'chat', 'money', 'announcements', 'other'].includes(x.key)).map((x: Rec, i: number) => <View key={x.key}>{i > 0 && <Divider inset={20} />}<Row title={x.label} sub={HINT[x.key]} right={<Toggle label={x.label} value={x.on} onChange={() => toggle(x.key)} />} /></View>)}</Group>
          <Section title="Quiet hours">
            <Group>
              <Row title="Arrive silently at night" right={<Toggle label="Quiet hours" value={p.quietEnabled} onChange={(v) => save({ quietEnabled: v }, { quietEnabled: v })} />} />
              {p.quietEnabled && <View style={{ flexDirection: 'row', gap: 12, padding: 16, paddingTop: 4 }}><View style={{ flex: 1 }}><TimeField label="From" value={p.quietFrom} onChange={(v) => save({ quietFrom: v }, { quietFrom: v })} /></View><View style={{ flex: 1 }}><TimeField label="Until" value={p.quietTo} onChange={(v) => save({ quietTo: v }, { quietTo: v })} /></View></View>}
            </Group>
          </Section>
          {staff && <Section title="Morning brief"><Group><Row title="Your day at 9 AM" sub="Tasks, events and follow-ups in one notification" right={<Toggle label="Morning brief" value={p.morningBrief} onChange={(v) => save({ morningBrief: v }, { morningBrief: v })} />} /></Group></Section>}
          <Button label="Sounds and pop-ups" kind="ghost" onPress={() => Linking.openSettings()} style={{ marginTop: 20, marginHorizontal: space.gutter }} />
        </>
      )}
    </Screen>
  );
}

import { useState } from 'react';
import { View } from 'react-native';
import { BellRing, X } from 'lucide-react-native';
import Animated, { FadeIn, FadeOut, LinearTransition } from 'react-native-reanimated';
import { radius, space, useColors } from '@/theme';
import { ApiError, api, type Rec } from '@/lib/api';
import { refreshAll, useGet } from '@/lib/query';
import { ago, count } from '@/lib/format';
import { MODULES } from '@/modules/catalogue';
import { Button, Chips, Divider, Empty, Field, Labeled, LoadError, Mark, PEOPLE, Press, RemoteSelect, Row, RowBones, Screen, Section, Select, T, useOverlay } from '@/ui';
import { useSharedValue } from 'react-native-reanimated';

const WHO = [{ value: 'ALL_STAFF', label: 'All staff' }, { value: 'DEPARTMENTS', label: 'Departments' }, { value: 'USERS', label: 'People' }, { value: 'ROLES', label: 'Roles' }, { value: 'CLIENTS', label: 'Clients' }, { value: 'FREELANCERS', label: 'Freelancers' }];
const ROLES = [{ value: 'SUPER_ADMIN', label: 'Super admins' }, { value: 'MANAGER', label: 'Managers' }, { value: 'EMPLOYEE', label: 'Employees' }];
const NAMES: Record<string, string> = Object.fromEntries(WHO.map((w) => [w.value, w.label]));
// Pages of the CRM worth opening from a notification.
const PAGES = [{ value: '/admin/notifications', label: 'Nothing special' }, ...['tasks', 'projects', 'leaves', 'attendance', 'organizer', 'my-expenses', 'leads'].map((k) => { const m = MODULES.flatMap((g) => g.items).find((x) => x.key === k)!; return { value: `/admin/${k}`, label: m.label }; })];

export default function Broadcast() {
  const c = useColors();
  const { say, ask } = useOverlay();
  const past = useGet('/api/push/broadcasts');
  const [v, setV] = useState({ title: '', message: '', link: '/admin/notifications', type: 'ALL_STAFF', departments: [] as string[], roles: [] as string[] });
  const [people, setPeople] = useState<{ id: string; name: string }[]>([]);
  const [busy, setBusy] = useState(false), [error, setError] = useState<{ field?: string; text: string } | null>(null);
  const still = useSharedValue(0);
  const set = (k: string) => (x: any) => { setError(null); setV((o) => ({ ...o, [k]: x })); };
  const flip = (k: 'departments' | 'roles') => (x: string) => setV((o) => ({ ...o, [k]: o[k].includes(x) ? o[k].filter((y) => y !== x) : [...o[k], x] }));
  const portal = v.type === 'CLIENTS' || v.type === 'FREELANCERS';
  const whom = v.type === 'USERS' ? people.length : v.type === 'DEPARTMENTS' ? v.departments.length : v.type === 'ROLES' ? v.roles.length : 1;
  const meta = past.data?.meta;
  async function send() {
    if (!(await ask({ title: v.type === 'USERS' ? `Send to ${count(people.length, 'person', 'people')}?` : `Send to ${NAMES[v.type]!.toLowerCase()}?`, text: 'It cannot be taken back', yes: 'Send now' }))) return;
    setBusy(true); setError(null);
    try {
      const r = await api.post('/api/push/broadcasts', { title: v.title.trim(), message: v.message.trim(), link: portal || v.link === '/admin/notifications' ? null : v.link, audience: { type: v.type, departments: v.type === 'DEPARTMENTS' ? v.departments : [], roles: v.type === 'ROLES' ? v.roles : [], userIds: v.type === 'USERS' ? people.map((p) => p.id) : [] } });
      say(`Sent to ${count(r.data.recipients, 'person', 'people')}`); setV((o) => ({ ...o, title: '', message: '' })); refreshAll('/api/push', '/api/notifications', '/api/mobile/home');
    } catch (e) { setError({ field: (e as ApiError).body?.field, text: (e as Error).message }); } finally { setBusy(false); }
  }
  return (
    <Screen title="Send a notification" form footer={<Button label="Send" icon={BellRing} grow busy={busy} disabled={!v.title.trim() || !v.message.trim() || !whom} onPress={send} />}>
      <View accessible accessibilityLabel="Preview" style={{ marginHorizontal: space.gutter, marginBottom: 20, borderRadius: radius.xl, backgroundColor: c.subtle, padding: 14, flexDirection: 'row', gap: 12 }}>
        <View style={{ width: 38, height: 38, borderRadius: 19, backgroundColor: c.bg, alignItems: 'center', justifyContent: 'center' }}><Mark size={20} apart={still} /></View>
        <Animated.View layout={LinearTransition.duration(140)} style={{ flex: 1, gap: 1 }}><T v="small" tone="muted">Enfinito CRM, now</T><T v="label" style={{ fontWeight: '600' }} numberOfLines={1}>{v.title || 'Title'}</T><T v="small" numberOfLines={3}>{v.message || 'Message'}</T></Animated.View>
      </View>
      <View style={{ gap: 20 }}>
        <View style={{ paddingHorizontal: space.gutter, gap: 18 }}>
          <Field label="Title" value={v.title} onChangeText={set('title')} maxLength={80} error={error?.field === 'title' ? error.text : null} />
          <Field label="Message" value={v.message} onChangeText={set('message')} maxLength={400} multiline error={error?.field === 'message' ? error.text : null} />
        </View>
        <View style={{ gap: 12 }}>
          <T v="label" style={{ paddingHorizontal: space.gutter }}>To</T>
          <Chips options={WHO} value={v.type} onChange={(x) => x && set('type')(x)} />
          {v.type === 'DEPARTMENTS' && <Picks all={(meta?.departments ?? []).map((d: string) => ({ value: d, label: d }))} on={v.departments} flip={flip('departments')} />}
          {v.type === 'ROLES' && <Picks all={ROLES} on={v.roles} flip={flip('roles')} />}
          {v.type === 'USERS' && <View style={{ paddingHorizontal: space.gutter, gap: 10 }}>
            <RemoteSelect path={PEOPLE.path} map={(p: any) => ({ value: p.userId, label: p.name, sub: p.sub, avatar: p.avatar })} value={null} placeholder="Add a person" onChange={(id, o) => { if (id && o) setPeople((x) => (x.some((y) => y.id === id) ? x : [...x, { id, name: o.label }])); }} />
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{people.map((p) => <Animated.View key={p.id} entering={FadeIn.duration(150)} exiting={FadeOut.duration(120)} layout={LinearTransition.duration(180)}><Press onPress={() => setPeople((x) => x.filter((y) => y.id !== p.id))} accessibilityLabel={`Remove ${p.name}`} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, height: 36, borderRadius: 18, paddingHorizontal: 13, backgroundColor: c.subtle }}><T v="label">{p.name}</T><X size={14} color={c.muted} /></Press></Animated.View>)}</View>
          </View>}
        </View>
        {!portal && <View style={{ paddingHorizontal: space.gutter }}><Labeled><Select label="Opens" options={PAGES} value={v.link} onChange={set('link')} /></Labeled></View>}
        {error && !['title', 'message'].includes(error.field ?? '') && <T v="label" tone="danger" style={{ paddingHorizontal: space.gutter }}>{error.text}</T>}
        {meta && !meta.pushReady && <T v="small" tone="muted" style={{ paddingHorizontal: space.gutter }}>Push is not set up yet. Phones will show it at their next check</T>}
      </View>
      <Section title="Sent">
        {past.isError ? <LoadError error={past.error} retry={past.refetch} /> : !past.data ? <RowBones n={3} lead={false} /> : !past.data.data.length ? <Empty icon={BellRing} title="Nothing sent yet" />
          : past.data.data.map((b: Rec, i: number) => <View key={b.id}>{i > 0 && <Divider />}<Row title={b.title} sub={b.message} meta={count(b.recipients, 'person', 'people')} right={<T v="small" tone="muted">{ago(b.createdAt)}</T>} /></View>)}
      </Section>
    </Screen>
  );
}
function Picks({ all, on, flip }: { all: { value: string; label: string }[]; on: string[]; flip: (v: string) => void }) {
  const c = useColors();
  return <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingHorizontal: space.gutter }}>{all.map((o) => { const yes = on.includes(o.value); return <Press key={o.value} scale={0.95} haptic accessibilityRole="checkbox" accessibilityState={{ checked: yes }} onPress={() => flip(o.value)} style={{ minHeight: 40, borderRadius: 12, paddingHorizontal: 14, justifyContent: 'center', borderWidth: 1.5, borderColor: yes ? c.primary : c.line }}><T v="label" tone={yes ? 'text' : 'muted'}>{o.label}</T></Press>; })}</View>;
}

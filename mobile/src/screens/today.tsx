/** The staff home: decisions waiting, what is on today, and where the money and work stand. */
import { useEffect, useState } from 'react';
import { Linking, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useRouter } from 'expo-router';
import Animated, { FadeOutUp } from 'react-native-reanimated';
import { BellRing, CalendarRange, CheckCheck, ClipboardList, ListTodo, Phone, Search, Sun, X } from 'lucide-react-native';
import { space, useColors } from '@/theme';
import { api, type Rec } from '@/lib/api';
import { useGet, refreshAll } from '@/lib/query';
import { useMe, useSession } from '@/lib/session';
import { askPushPermission, pushPermission, startPush } from '@/lib/push';
import { confirm } from '@/lib/haptics';
import { count, longDay, money, onDay, relDay, shortMoney, time } from '@/lib/format';
import { resolveLink } from '@/lib/links';
import { Avatar, Badge, Bar, Bone, Button, CheckCircle, CountUp, Divider, Empty, Group, IconButton, LoadError, MonthBars, Press, Rise, RowBones, Screen, Section, T, useOverlay } from '@/ui';
import { Create } from './create';

const ICON: Record<string, any> = { EVENT: CalendarRange, TASK: ClipboardList, LEAD: Phone, TODO: ListTodo };

export function Today() {
  const c = useColors();
  const router = useRouter();
  const me = useMe();
  const { can } = useSession();
  const home = useGet('/api/mobile/home', { refetchInterval: 60_000 });
  const stats = useGet(can('dashboard.view') ? '/api/dashboard/stats' : null);
  const d = home.data?.data;
  return (
    <View style={{ flex: 1 }}>
      <Screen title="Today" sub={longDay()} back={false} pad={96} onRefresh={() => Promise.all([home.refetch(), stats.refetch()])}
        right={<><IconButton icon={Search} label="Search" onPress={() => router.push('/search')} /><Press onPress={() => router.push('/settings')} accessibilityLabel="Your account" style={{ width: 48, height: 48, alignItems: 'center', justifyContent: 'center' }}><Avatar name={me.user.name} uri={me.user.avatar} size={34} /></Press></>}>
        <AskNotifications />
        {!!d?.approvals && (
          <Rise>
            <Press onPress={() => router.navigate('/inbox?tab=approvals' as any)} accessibilityLabel={`${d.approvals} waiting for your decision`}
              style={{ marginHorizontal: space.gutter, backgroundColor: c.primary, borderRadius: 18, padding: 18, flexDirection: 'row', alignItems: 'center', gap: 14, marginBottom: 8 }}>
              <CountUp value={d.approvals} format="int" size={34} color={c.onPrimary} />
              <T v="strong" tone="onPrimary" style={{ flex: 1 }}>waiting for your decision</T>
              <CheckCheck size={22} color={c.onPrimary} />
            </Press>
          </Rise>
        )}
        {d?.attendance?.checkIn && <T v="small" tone="muted" style={{ paddingHorizontal: space.gutter, marginTop: 6 }}>In at {time(d.attendance.checkIn)}{d.attendance.checkOut ? `, out at ${time(d.attendance.checkOut)}` : ''}</T>}
        {home.isLoading ? <RowBones n={4} /> : home.isError && !d ? <LoadError error={home.error} retry={home.refetch} /> : <Agenda items={d?.agenda ?? []} overdue={d?.overdueTasks ?? 0} />}
        {can('dashboard.view') && <Standing s={stats.data?.data} loading={stats.isLoading} />}
      </Screen>
      <Create />
    </View>
  );
}

function AskNotifications() {
  const c = useColors();
  const me = useMe();
  const { say } = useOverlay();
  const [show, setShow] = useState(false);
  useEffect(() => { (async () => { if (!(await pushPermission()) && (await AsyncStorage.getItem('asked.push')) !== '1') setShow(true); })(); }, []);
  if (!show) return null;
  const close = () => { setShow(false); AsyncStorage.setItem('asked.push', '1'); };
  return (
    <Animated.View exiting={FadeOutUp.duration(180)} style={{ marginHorizontal: space.gutter, marginBottom: 12, borderRadius: 18, borderWidth: 1, borderColor: c.line, padding: 16, gap: 14 }}>
      <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
        <BellRing size={21} color={c.tone.blue.solid} />
        <T v="label" style={{ flex: 1 }}>Get told when something needs you</T>
        <IconButton icon={X} label="Not now" size={18} tone={c.muted} onPress={close} style={{ margin: -10 }} />
      </View>
      <Button size="sm" kind="secondary" label="Turn on notifications" onPress={async () => { const ok = await askPushPermission(); close(); if (ok) { await startPush(me); say('Notifications are on'); } else say('Allow them in the phone settings', { bad: true, action: { label: 'Settings', run: () => Linking.openSettings() } }); }} />
    </Animated.View>
  );
}

function Agenda({ items, overdue }: { items: Rec[]; overdue: number }) {
  const router = useRouter();
  const [gone, setGone] = useState<string[]>([]);
  const shown = items.filter((i) => !gone.includes(i.id));
  const late = shown.filter((i) => i.late), today = shown.filter((i) => !i.late);
  const finish = (id: string) => setGone((g) => [...g, id]);
  const undo = (id: string) => setGone((g) => g.filter((x) => x !== id));
  if (!shown.length) return <Empty icon={Sun} title="Nothing due today" text="Events, tasks, to-dos and follow-ups show up here" action="Open the calendar" onAction={() => router.push('/organizer')} />;
  return (
    <>
      {!!late.length && <Section title="Late" action={overdue > late.filter((i) => i.kind === 'TASK').length ? `All ${overdue}` : undefined} onAction={() => router.push('/list/tasks' as any)}>{late.map((i, n) => <Item key={i.kind + i.id} i={i} n={n} onDone={finish} onUndo={undo} last={n === late.length - 1} />)}</Section>}
      {!!today.length && <Section title={late.length ? 'Today' : 'On today'} style={late.length ? undefined : { marginTop: 12 }}>{today.map((i, n) => <Item key={i.kind + i.id} i={i} n={n + late.length} onDone={finish} onUndo={undo} last={n === today.length - 1} />)}</Section>}
    </>
  );
}
function Item({ i, n, onDone, onUndo, last }: { i: Rec; n: number; onDone: (id: string) => void; onUndo: (id: string) => void; last: boolean }) {
  const c = useColors();
  const router = useRouter();
  const { can } = useSession();
  const { say } = useOverlay();
  const [done, setDone] = useState(false);
  const Icon = ICON[i.kind] ?? ClipboardList;
  const soon = i.kind === 'EVENT' && !i.allDay ? Math.round((+new Date(i.at) - Date.now()) / 60_000) : null;
  const canFinish = i.kind === 'TODO' ? can('organizer.manage') : i.kind === 'TASK' && can('tasks.update');
  async function finish() {
    setDone(true); confirm();
    const set = (back: boolean) => (i.kind === 'TODO' ? api.patch(`/api/organizer/todos/${i.id}`, { status: back ? 'OPEN' : 'DONE' }) : api.patch(`/api/tasks/${i.id}/status`, { status: back ? i.status : 'COMPLETED' }));
    try {
      await set(false);
      setTimeout(() => onDone(i.id), 450);
      say('Done', { action: { label: 'Undo', run: () => { set(true).then(() => { setDone(false); onUndo(i.id); refreshAll('/api/tasks', '/api/organizer'); }).catch((e) => say(e.message, { bad: true })); } } });
      refreshAll('/api/tasks', '/api/organizer');
    } catch (e) { setDone(false); say((e as Error).message, { bad: true }); }
  }
  return (
    <Rise i={n}>
      <Press fill onPress={() => { const to = resolveLink(i.link); if (to) router.push(to as any); }} style={{ flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: space.gutter, paddingVertical: 12, minHeight: 62 }}>
        <View style={{ width: 28, alignItems: 'center' }}>{canFinish ? <CheckCircle done={done} onPress={done ? undefined : finish} label={`Finish ${i.title}`} /> : <Icon size={21} color={i.kind === 'EVENT' ? c.tone.blue.solid : c.muted} strokeWidth={1.9} />}</View>
        <View style={{ flex: 1, gap: 2 }}>
          <T v="strong" numberOfLines={2} tone={done ? 'muted' : 'text'} style={[{ fontWeight: '500' }, done && { textDecorationLine: 'line-through' }]}>{i.title}</T>
          {!!i.sub && <T v="small" tone="muted" numberOfLines={1}>{i.sub}</T>}
        </View>
        {i.late ? <T v="label" tone="danger">{relDay(i.at)}</T> : i.allDay ? (i.kind === 'EVENT' ? <T v="label" tone="muted">All day</T> : null) : (
          <View style={{ alignItems: 'flex-end' }}>
            <T v="label" num>{time(i.at)}</T>
            {soon !== null && soon > 0 && soon <= 60 && <T v="small" tone="brand">in {soon} min</T>}
            {soon !== null && soon <= 0 && Date.now() < +new Date(i.end) && <T v="small" tone="brand">now</T>}
          </View>
        )}
      </Press>
      {!last && <Divider inset={62} />}
    </Rise>
  );
}

function Standing({ s, loading }: { s: Rec | undefined; loading: boolean }) {
  const router = useRouter();
  if (loading) return <Section title="Money"><View style={{ paddingHorizontal: space.gutter, gap: 14 }}><Bone w="40%" h={26} /><Bone h={110} r={12} /></View></Section>;
  if (!s) return null;
  const inv = s.invoices as Rec | undefined;
  const owed = inv ? ['SENT', 'PARTIALLY_PAID', 'OVERDUE'].reduce((a, k) => a + (inv[k]?.due ?? 0), 0) : 0;
  const series = (s.revenueVsProfit ?? []).map((m: Rec) => ({ label: m.month, value: m.revenue }));
  const stages = Object.entries((s.leads?.pipeline ?? {}) as Rec).filter(([k, v]) => !['WON', 'LOST'].includes(k) && (v as Rec).count);
  const most = Math.max(1, ...stages.map(([, v]) => (v as Rec).count));
  return (
    <>
      {series.some((m: Rec) => m.value) && <Section title="Income" action="Finance" onAction={() => router.push('/finance')}><View style={{ paddingHorizontal: space.gutter }}><MonthBars data={series} format={(n) => shortMoney(n)} /></View></Section>}
      {!!owed && (
        <Section title="Unpaid invoices" action="All" onAction={() => router.push('/list/invoices' as any)}>
          <View style={{ paddingHorizontal: space.gutter, paddingBottom: 8 }}><CountUp value={owed} format="bdt" size={30} /></View>
          {(s.recentInvoices ?? []).filter((i: Rec) => i.due > 0).slice(0, 3).map((i: Rec) => (
            <Press key={i._id} fill onPress={() => router.push(`/invoice/${i._id}` as any)} style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: space.gutter, minHeight: 54, gap: 12 }}>
              <View style={{ flex: 1 }}><T v="label" numberOfLines={1}>{i.clientId?.company ?? i.clientId?.userId?.name}</T><T v="small" tone="muted">{i.invoiceNumber}, due {onDay(i.dueDate)}</T></View>
              <T v="label" num>{money(i.due, i.currency)}</T>
            </Press>
          ))}
        </Section>
      )}
      {!!stages.length && (
        <Section title="Open leads" action="All" onAction={() => router.push('/list/leads' as any)}>
          <Group style={{ padding: 16, gap: 14 }}>
            {stages.map(([k, v]) => (
              <View key={k} style={{ gap: 7 }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}><Badge value={k} /><T v="label" num>{count((v as Rec).count, 'lead')}{(v as Rec).value ? `, ${shortMoney((v as Rec).value)}` : ''}</T></View>
                <Bar value={(v as Rec).count / most} />
              </View>
            ))}
          </Group>
        </Section>
      )}
    </>
  );
}

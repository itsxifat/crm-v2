import { useEffect, useState } from 'react';
import { Linking, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { ClipboardList, Flag, Globe, MessageSquare, Plus, ReceiptText } from 'lucide-react-native';
import { space, useColors } from '@/theme';
import { api, type Rec } from '@/lib/api';
import { refreshAll, useGet } from '@/lib/query';
import { useSession } from '@/lib/session';
import { labelOf } from '@/lib/status';
import { confirm } from '@/lib/haptics';
import { count, date, money, onDay, relDay } from '@/lib/format';
import { webRoute } from '@/modules/catalogue';
import { overdue, urgent } from '@/modules/lists';
import { Avatar, Badge, Bar, Button, CheckCircle, Divider, Empty, Facts, IconButton, LoadError, MenuSheet, Rise, Ring, Row, RowBones, Screen, Section, Segmented, T, useOverlay } from '@/ui';
import { Composer, Loaded, Thread } from '@/screens/parts';

// The same moves as lib/projectStatus.js. Cancelling asks about refunds, so it stays on the CRM page.
const MOVES: Record<string, string[]> = {
  PENDING: ['IN_PROGRESS', 'ON_HOLD'], IN_PROGRESS: ['IN_REVIEW', 'REVISION', 'ON_HOLD'], IN_REVIEW: ['APPROVED', 'REVISION', 'IN_PROGRESS'], REVISION: ['IN_PROGRESS', 'IN_REVIEW'],
  APPROVED: ['DELIVERED'], ACTIVE: ['EXPIRING_SOON', 'ON_HOLD'], RENEWED: ['ACTIVE', 'EXPIRING_SOON'], ON_HOLD: ['IN_PROGRESS', 'ACTIVE'],
};
const MONTHLY = ['ACTIVE', 'EXPIRING_SOON', 'ON_HOLD'];

export default function Project() {
  const { id, tab } = useLocalSearchParams<{ id: string; tab?: string }>();
  const query = useGet(`/api/projects/${id}`);
  return <Loaded query={query} title="Project">{(d) => <Page p={d.data} money={!!d.meta?.canViewFinancials} reload={query.refetch} first={tab} />}</Loaded>;
}
function Page({ p, money: seesMoney, reload, first }: { p: Rec; money: boolean; reload: () => Promise<any>; first?: string }) {
  const router = useRouter();
  const { can } = useSession();
  const { say } = useOverlay();
  const tabs = [{ value: 'overview', label: 'Overview' }, { value: 'tasks', label: 'Tasks' }, { value: 'chat', label: 'Chat' }, ...(seesMoney ? [{ value: 'money', label: 'Money' }] : [])];
  const start = { discussion: 'chat', payments: 'money', invoices: 'money', expenses: 'money' }[first ?? ''] ?? first ?? 'overview';
  const [on, setOn] = useState(tabs.some((t) => t.value === start) ? start : 'overview');
  const [stage, setStage] = useState(false);
  const base = `/api/projects/${p.id}`;
  const refresh = () => refreshAll(base, '/api/projects', '/api/mobile/home');
  const done = (p.tasks ?? []).filter((t: Rec) => t.status === 'COMPLETED').length;
  const moves = (MOVES[p.status] ?? []).filter((s) => (p.projectType === 'MONTHLY' ? MONTHLY.includes(s) : s !== 'ACTIVE' && s !== 'EXPIRING_SOON'));
  async function move(status: string) { try { await api.patch(`${base}/status`, { status }); say(labelOf(status)); await refresh(); } catch (e) { say((e as Error).message, { bad: true }); } }
  return (
    <Screen title={p.name} sub={[p.projectCode, p.clientId?.company ?? p.clientId?.userId?.name].filter(Boolean).join(', ')} onRefresh={refresh}
      right={<IconButton icon={Globe} label="Open the full page" onPress={() => router.push(webRoute(`/admin/projects/${p.id}`, p.name) as any)} />}
      titleRight={p.tasks?.length ? <Ring value={done / p.tasks.length} size={52} stroke={5} tone={done === p.tasks.length ? 'green' : 'blue'}><T v="small" num maxFontSizeMultiplier={1} style={{ fontWeight: '600' }}>{done}/{p.tasks.length}</T></Ring> : undefined}
      footer={on === 'chat' ? <Composer placeholder="Write to the team" send={async (content) => { await api.post(`${base}/discussion`, { content }); await refreshAll(`${base}/discussion`); }} /> : undefined}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: space.gutter, marginBottom: 14 }}>
        <Badge value={p.status} /><Badge value={p.priority} />
        <View style={{ flex: 1 }} />
        {can('projects.update') && !!moves.length && <Button size="sm" kind="secondary" label="Change status" onPress={() => setStage(true)} />}
      </View>
      <View style={{ paddingHorizontal: space.gutter }}><Segmented options={tabs} value={on} onChange={setOn} /></View>
      <Rise key={on} style={{ marginTop: 14 }}>
        {on === 'overview' ? <Overview p={p} refresh={refresh} /> : on === 'tasks' ? <Tasks p={p} /> : on === 'chat' ? <Chat base={base} /> : <Money p={p} base={base} />}
      </Rise>
      <MenuSheet open={stage} onClose={() => setStage(false)} title="Move to" items={moves.map((s) => ({ label: labelOf(s), onPress: () => move(s) }))} />
    </Screen>
  );
}

function Overview({ p, refresh }: { p: Rec; refresh: () => Promise<any> }) {
  const router = useRouter();
  const { can } = useSession();
  const { say } = useOverlay();
  const edit = can('projects.update');
  const [flipped, setFlipped] = useState<Record<string, boolean>>({});
  useEffect(() => setFlipped({}), [p]);
  async function toggle(m: Rec) {
    const to = !m.completed; setFlipped((f) => ({ ...f, [m.id]: to })); if (to) confirm();
    try { await api.put(`/api/milestones/${m.id}`, { completed: to }); await refresh(); } catch (e) { setFlipped((f) => ({ ...f, [m.id]: m.completed })); say((e as Error).message, { bad: true }); }
  }
  const team = [p.projectManagerId, ...(p.teamMembers ?? [])].filter((x, i, a) => x?.name && a.findIndex((y) => y?.id === x.id) === i);
  return (
    <>
      <Facts items={[
        ['Customer', p.clientId?.company ?? p.clientId?.userId?.name, can('sales.customers.view') && p.clientId?.id ? () => router.push(`/client/${p.clientId.id}` as any) : undefined],
        ['Service', p.category], ['Started', date(p.startDate)], ['Deadline', p.deadline ? relDay(p.deadline) : null], ['Next bill', p.projectType === 'MONTHLY' ? date(p.nextBillingDate) : null],
        ['Files', p.driveLink ? 'Open folder' : null, p.driveLink ? () => Linking.openURL(p.driveLink) : undefined],
      ]} />
      {!!(p.brief || p.description) && <Section title="Brief"><T selectable style={{ paddingHorizontal: space.gutter }}>{String(p.brief || p.description).replace(/<[^>]+>/g, ' ').trim()}</T></Section>}
      {!!team.length && <Section title="Team">{team.map((m: Rec, i: number) => <View key={m.id}>{i > 0 && <Divider inset={74} />}<Row title={m.name} sub={i === 0 && m.id === p.projectManagerId?.id ? 'Project manager' : null} lead={<Avatar name={m.name} uri={m.avatar} />} /></View>)}</Section>}
      <Section title="Milestones" action={edit ? 'Add' : undefined} onAction={() => router.push(`/form/milestone?projectId=${p.id}` as any)}>
        {p.milestones?.length ? p.milestones.map((m: Rec) => { const on = flipped[m.id] ?? m.completed; return <Row key={m.id} title={m.title} strike={on} muted={on} meta={m.dueDate ? relDay(m.dueDate) : null} lead={<CheckCircle done={on} label={m.title} onPress={edit ? () => toggle(m) : undefined} />} />; })
          : <Empty icon={Flag} title="No milestones" />}
      </Section>
    </>
  );
}
function Tasks({ p }: { p: Rec }) {
  const router = useRouter();
  const { can } = useSession();
  const q = useGet(`/api/projects/${p.id}/tasks`);
  if (q.isLoading) return <RowBones n={5} lead={false} />;
  if (q.isError) return <LoadError error={q.error} retry={q.refetch} />;
  const add = can('tasks.create') ? () => router.push(`/form/task?projectId=${p.id}` as any) : undefined;
  const rows = [...(q.data.data as Rec[])].sort((a, b) => Number(a.status === 'COMPLETED') - Number(b.status === 'COMPLETED'));
  if (!rows.length) return <Empty icon={ClipboardList} title="No tasks yet" action={add && 'Add a task'} onAction={add} />;
  return <>{rows.map((t, i) => <View key={t.id}>{i > 0 && <Divider />}<Row title={t.title} strike={t.status === 'COMPLETED'} muted={t.status === 'COMPLETED'} dot={urgent(t.priority)} late={overdue(t.dueDate, t.status)} sub={t.assignedEmployeeId?.userId?.name ?? 'Nobody assigned'} badge={t.status} meta={t.dueDate ? relDay(t.dueDate) : null} onPress={() => router.push(`/task/${t.id}` as any)} /></View>)}
    {add && <View style={{ padding: space.gutter }}><Button label="Add a task" icon={Plus} kind="secondary" onPress={add} /></View>}</>;
}
function Chat({ base }: { base: string }) {
  const q = useGet(`${base}/discussion`, { refetchInterval: 15_000 });
  if (q.isLoading) return <RowBones n={4} />;
  if (q.isError) return <LoadError error={q.error} retry={q.refetch} />;
  return <Thread messages={q.data.data.map((m: Rec) => ({ ...m, who: m.user }))} empty={{ icon: MessageSquare, title: 'No messages yet' }} />;
}
function Money({ p, base }: { p: Rec; base: string }) {
  const c = useColors();
  const router = useRouter();
  const { can } = useSession();
  const inv = useGet(`${base}/invoices`), exp = useGet(`${base}/expenses`);
  const invoices: Rec[] = inv.data?.data ?? [], expenses: Rec[] = exp.data?.data ?? [];
  return (
    <>
      <View style={{ paddingHorizontal: space.gutter, gap: 8, marginBottom: 6 }}>
        <T v="title" num>{money(p.budget, p.currency)}</T>
        <Bar value={p.budget ? p.paidAmount / p.budget : 0} tone="green" height={8} />
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}><T v="label" num color={c.tone.green.fg}>{money(p.paidAmount || 0, p.currency)} paid</T><T v="label" num tone="muted">{money(p.dueAmount || 0, p.currency)} due</T></View>
      </View>
      <View style={{ marginTop: 14 }}><Facts items={[['Costs', money(p.approvedExpenses || 0, p.currency)], ['Profit so far', money(p.profit || 0, p.currency)], ['Not invoiced yet', inv.data?.summary?.uninvoiced ? money(inv.data.summary.uninvoiced, p.currency) : null]]} /></View>
      <Section title="Invoices" action={can('sales.invoices.create') ? 'New' : undefined} onAction={() => router.push(webRoute(`/admin/invoices/new?projectId=${p.id}`, 'New invoice') as any)}>
        {inv.isLoading ? <RowBones n={2} lead={false} /> : invoices.length ? invoices.map((i) => <Row key={i.id} title={i.invoiceNumber} sub={`Due ${onDay(i.dueDate)}`} meta={money(i.total, i.currency)} badge={i.status} onPress={() => router.push(`/invoice/${i.id}` as any)} />) : <Empty icon={ReceiptText} title="No invoices" />}
      </Section>
      {!!expenses.length && <Section title={count(expenses.length, 'cost')}>{expenses.map((e) => <Row key={e.id ?? e._id} title={e.title} sub={date(e.date)} meta={money(e.amount, e.currency)} badge={e.status} onPress={can('finance.payments.request') ? () => router.push(`/record/expenses/${e.id ?? e._id}` as any) : undefined} />)}</Section>}
    </>
  );
}

/** What clients, freelancers and vendors see. */
import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { useRouter } from 'expo-router';
import { Bell, Building2, FileText, FolderOpen, HandCoins, LayoutDashboard, LogOut, PackageCheck, Settings2, UserCircle } from 'lucide-react-native';
import { radius, space, useColors } from '@/theme';
import { api, type Rec } from '@/lib/api';
import { refreshAll, useGet } from '@/lib/query';
import { useMe, useSession } from '@/lib/session';
import { count, date, money, onDay, relDay } from '@/lib/format';
import { webRoute } from '@/modules/catalogue';
import { Avatar, Badge, Bar, Bone, Button, Chips, CountUp, Divider, Empty, Group, IconButton, LoadError, MenuSheet, Press, Ring, Rise, Row, RowBones, Screen, Section, T, useOverlay } from '@/ui';
import { isLate, owedOn } from './bill';

const first = (name?: string) => (name ?? '').split(' ')[0];
const progressOf = (p: Rec) => (p._count?.tasks ? (p.completedTaskCount ?? 0) / p._count.tasks : null);
const newsButton = (go: () => void, unread: number) => <IconButton icon={Bell} label="Notifications" badge={unread} onPress={go} />;

function ProjectCard({ p, i }: { p: Rec; i: number }) {
  const c = useColors();
  const router = useRouter();
  const done = progressOf(p), next = p.nextMilestone;
  return (
    <Rise i={i}>
      <Press onPress={() => router.push(`/portal/project/${p.id ?? p._id}` as any)} style={{ marginHorizontal: space.gutter, marginBottom: 12, borderRadius: radius.lg, borderWidth: 1, borderColor: c.line, backgroundColor: c.raised, padding: 16, gap: 12 }}>
        <View style={{ flexDirection: 'row', gap: 14, alignItems: 'center' }}>
          <View style={{ flex: 1, gap: 6 }}><T v="strong" numberOfLines={2}>{p.name}</T><Badge value={p.status} /></View>
          {done !== null && <Ring value={done} size={50} tone={done === 1 ? 'green' : 'blue'}><T v="small" num maxFontSizeMultiplier={1} style={{ fontWeight: '600' }}>{Math.round(done * 100)}%</T></Ring>}
        </View>
        {(next || p.deadline || p.nextBillingDate) && <T v="small" tone="muted">{next ? `Next: ${next.title}, ${onDay(next.dueDate)}` : p.deadline ? `Ready by ${date(p.deadline)}` : `Renews ${date(p.nextBillingDate)}`}</T>}
      </Press>
    </Rise>
  );
}
function BillRow({ i }: { i: Rec }) {
  const router = useRouter();
  return <Row title={i.projectId?.name ?? i.invoiceNumber} sub={`${i.invoiceNumber}${i.status === 'PAID' ? '' : `, due ${onDay(i.dueDate)}`}`} meta={money(i.status === 'PAID' ? i.total : owedOn(i), i.currency)} badge={isLate(i) ? 'OVERDUE' : i.status} onPress={() => router.push(`/portal/invoice/${i.id ?? i._id}` as any)} />;
}

export function ClientHome() {
  const c = useColors();
  const router = useRouter();
  const me = useMe();
  const projects = useGet('/api/client/projects'), invoices = useGet('/api/client/invoices');
  const s = invoices.data?.summary;
  const unpaid = ((invoices.data?.invoices ?? []) as Rec[]).filter((i) => !['PAID', 'CANCELLED', 'DRAFT'].includes(i.status) && owedOn(i) > 0).sort((a, b) => +new Date(a.dueDate) - +new Date(b.dueDate));
  const live = ((projects.data?.projects ?? []) as Rec[]).filter((p) => !['DELIVERED', 'CANCELLED', 'RENEWED'].includes(p.status));
  return (
    <Screen title={`Hello, ${first(me.user.name)}`} sub={me.companies.find((x) => x.id === me.user.activeClientId)?.name} back={false} right={newsButton(() => router.push('/news' as any), me.unread)} onRefresh={() => Promise.all([projects.refetch(), invoices.refetch()])}>
      {invoices.isLoading ? <View style={{ padding: space.gutter }}><Bone h={120} r={22} /></View> : !!s?.outstanding && (
        <Rise>
          <Press onPress={() => router.navigate('/inbox' as any)} accessibilityLabel={`${money(s.outstanding, s.currency)} to pay`} style={{ marginHorizontal: space.gutter, borderRadius: 22, backgroundColor: c.primary, padding: 20, gap: 4 }}>
            <T v="label" color={c.onPrimary} style={{ fontWeight: '400' }}>To pay</T>
            {s.currency === 'BDT' ? <CountUp value={s.outstanding} format="bdt" size={36} color={c.onPrimary} /> : <T v="display" num color={c.onPrimary}>{money(s.outstanding, s.currency)}</T>}
            <T v="label" color={c.onPrimary} style={{ fontWeight: '400' }}>{s.overdueCount ? `${count(s.overdueCount, 'invoice')} overdue` : unpaid[0] ? `Next due ${onDay(unpaid[0].dueDate)}` : ''}</T>
          </Press>
        </Rise>
      )}
      <Section title="Projects" action={live.length > 3 ? 'All' : undefined} onAction={() => router.navigate('/work' as any)}>
        {projects.isLoading ? <RowBones n={3} lead={false} /> : projects.isError ? <LoadError error={projects.error} retry={projects.refetch} /> : live.length ? live.slice(0, 3).map((p, i) => <ProjectCard key={p._id} p={p} i={i} />) : <Empty icon={FolderOpen} title="No projects running" />}
      </Section>
      {!!unpaid.length && <Section title="Invoices" action="All" onAction={() => router.navigate('/inbox' as any)}>{unpaid.slice(0, 3).map((i, n) => <View key={i._id}>{n > 0 && <Divider />}<BillRow i={i} /></View>)}</Section>}
    </Screen>
  );
}

export function ClientInvoices() {
  const q = useGet('/api/client/invoices?limit=100');
  const [on, setOn] = useState<string | null>(null);
  const all = (q.data?.invoices ?? []) as Rec[], s = q.data?.summary;
  const rows = all.filter((i) => (on === 'open' ? i.status !== 'PAID' && i.status !== 'CANCELLED' : on === 'paid' ? i.status === 'PAID' : true));
  return (
    <Screen title="Invoices" back={false} onRefresh={q.refetch}>
      {!!s?.billed && !s.mixedCurrency && <View style={{ paddingHorizontal: space.gutter, gap: 8, marginBottom: 16 }}><Bar value={s.collected / s.billed} tone="green" height={8} /><View style={{ flexDirection: 'row', justifyContent: 'space-between' }}><T v="label">{money(s.collected, s.currency)} paid</T><T v="label" tone="muted">{money(s.outstanding, s.currency)} to pay</T></View></View>}
      <View style={{ marginBottom: 6 }}><Chips options={[{ value: '', label: 'All' }, { value: 'open', label: 'To pay' }, { value: 'paid', label: 'Paid' }]} value={on} onChange={setOn} /></View>
      {q.isLoading ? <RowBones lead={false} /> : q.isError ? <LoadError error={q.error} retry={q.refetch} /> : rows.length ? rows.map((i, n) => <Rise key={i._id} i={n}>{n > 0 && <Divider />}<BillRow i={i} /></Rise>) : <Empty icon={FileText} title={on === 'open' ? 'Nothing to pay' : 'No invoices'} />}
    </Screen>
  );
}

export function PortalProjects() {
  return useMe().user.role === 'CLIENT' ? <ClientProjects /> : <FreelancerProjects />;
}
function ClientProjects() {
  const q = useGet('/api/client/projects');
  const all = (q.data?.projects ?? []) as Rec[];
  return <Screen title="Projects" back={false} onRefresh={q.refetch}>{q.isLoading ? <RowBones lead={false} /> : q.isError ? <LoadError error={q.error} retry={q.refetch} /> : all.length ? all.map((p, i) => <ProjectCard key={p._id} p={p} i={i} />) : <Empty icon={FolderOpen} title="No projects yet" />}</Screen>;
}

// The server's own rule: accept, then start; delivery is confirmed by the project manager.
const NEXT: Record<string, { action: string; label: string; said: string }> = { ASSIGNED: { action: 'accept', label: 'Accept', said: 'Accepted' }, ACCEPTED: { action: 'start', label: 'Start work', said: 'Started' } };
function Job({ a, i }: { a: Rec; i: number }) {
  const c = useColors();
  const { say } = useOverlay();
  const [busy, setBusy] = useState(false);
  const next = NEXT[a.status];
  async function go() { setBusy(true); try { await api.patch(`/api/freelancer-assignments/${a._id}`, { action: next!.action }); say(next!.said); await refreshAll('/api/freelancer'); } catch (e) { say((e as Error).message, { bad: true }); } setBusy(false); }
  return (
    <Rise i={i} style={{ marginHorizontal: space.gutter, marginBottom: 12, borderRadius: radius.lg, borderWidth: 1, borderColor: c.line, backgroundColor: c.raised, padding: 16, gap: 12 }}>
      <View style={{ flexDirection: 'row', gap: 12 }}><View style={{ flex: 1, gap: 6 }}><T v="strong">{a.projectId?.name}</T><Badge value={a.status} label={a.status === 'ASSIGNED' ? 'New' : undefined} /></View>{!!a.paymentAmount && <View style={{ alignItems: 'flex-end', gap: 6 }}><T v="strong" num>{money(a.paymentAmount, a.currency)}</T><T v="small" tone="muted">{a.paymentStatus === 'PAID' ? 'Paid' : 'Not paid yet'}</T></View>}</View>
      {!!a.paymentNotes && <T v="small" tone="muted">{a.paymentNotes}</T>}
      {next && <Button size="sm" label={next.label} busy={busy} onPress={go} />}
    </Rise>
  );
}
export function FreelancerHome() {
  const me = useMe();
  const router = useRouter();
  const q = useGet('/api/freelancer/dashboard');
  const d = q.data?.data as Rec | undefined;
  const sum = (k: string) => (d?.summary?.[k]?.totals ?? []) as Rec[];
  const line = (k: string) => sum(k).map((t) => money(t.amount ?? t.total, t.currency)).join(' + ') || money(0);
  const live = ((d?.assignments ?? []) as Rec[]).filter((a) => ['ASSIGNED', 'ACCEPTED', 'IN_PROGRESS'].includes(a.status));
  return (
    <Screen title={`Hello, ${first(me.user.name)}`} back={false} onRefresh={q.refetch}>
      {q.isError && !d ? <LoadError error={q.error} retry={q.refetch} /> : !d ? <RowBones n={5} lead={false} /> : (
        <>
          <Group><Row title="Work under way" meta={line('accepted')} /><Divider inset={20} /><Row title="Waiting for payment" meta={line('awaitingPayment')} /><Divider inset={20} /><Row title="Paid to you" meta={line('paid')} /></Group>
          <Section title="Your work" action={d.assignments.length > live.length ? 'All' : undefined} onAction={() => router.navigate('/work' as any)}>{live.length ? live.map((a, i) => <Job key={a._id} a={a} i={i} />) : <Empty icon={HandCoins} title="No work right now" text="New projects show up here" />}</Section>
          {!!d.salaryPayouts?.length && <Section title="Salary">{d.salaryPayouts.map((s: Rec) => <Row key={s._id} title={s.period ?? date(s.createdAt)} meta={money(s.amount, s.currency)} badge={s.status} />)}</Section>}
        </>)}
    </Screen>
  );
}
function FreelancerProjects() {
  const q = useGet('/api/freelancer/dashboard');
  const all = (q.data?.data?.assignments ?? []) as Rec[];
  return <Screen title="Projects" back={false} onRefresh={q.refetch}>{q.isLoading ? <RowBones lead={false} /> : q.isError ? <LoadError error={q.error} retry={q.refetch} /> : all.length ? all.map((a, i) => <Job key={a._id} a={a} i={i} />) : <Empty icon={FolderOpen} title="No projects yet" />}</Screen>;
}
export function VendorHome() {
  const q = useGet('/api/projects?limit=100');
  const all = (q.data?.data ?? []) as Rec[];
  return <Screen title="Projects" back={false} onRefresh={q.refetch}>{q.isLoading ? <RowBones lead={false} /> : q.isError ? <LoadError error={q.error} retry={q.refetch} /> : all.length ? all.map((p, i) => <Rise key={p.id} i={i}><Row title={p.name} sub={p.projectCode} badge={p.status} meta={p.deadline ? relDay(p.deadline) : null} /><Divider /></Rise>) : <Empty icon={PackageCheck} title="No projects yet" />}</Screen>;
}

export function PortalMore() {
  const c = useColors();
  const router = useRouter();
  const me = useMe();
  const { signOut, pickCompany } = useSession();
  const { ask, say } = useOverlay();
  const [companies, setCompanies] = useState(false);
  const role = me.user.role;
  const rows = useMemo(() => {
    const web = (to: string, title: string) => () => router.push(webRoute(to, title) as any);
    return [
      role === 'CLIENT' && ['Documents', FileText, web('/client/documents', 'Documents')], me.companies.length > 1 && ['Switch company', Building2, () => setCompanies(true)],
      ['Profile', UserCircle, web(role === 'CLIENT' ? '/client/profile' : `/${role.toLowerCase()}/account`, 'Profile')], role === 'CLIENT' && ['Notifications', Bell, () => router.push('/news' as any)],
      ['Full website', LayoutDashboard, web(`/${role.toLowerCase()}`, 'Enfinito')], ['Settings', Settings2, () => router.push('/settings')],
    ].filter(Boolean) as [string, any, () => void][];
  }, [role, me.companies.length, router]);
  return (
    <Screen title="More" back={false}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: space.gutter, marginBottom: 18 }}><Avatar name={me.user.name} uri={me.user.avatar} size={56} /><View style={{ flex: 1 }}><T v="heading">{me.user.name}</T><T v="small" tone="muted">{me.user.email}</T></View></View>
      <Group>{rows.map(([label, Icon, run], i) => <View key={label}>{i > 0 && <Divider inset={54} />}<Row title={label} chevron lead={<Icon size={20} color={c.text} strokeWidth={1.9} />} onPress={run} /></View>)}</Group>
      <Button label="Sign out" kind="ghost" icon={LogOut} style={{ marginTop: 20, marginHorizontal: space.gutter }} onPress={async () => { if (await ask({ title: 'Sign out?', yes: 'Sign out', danger: true })) signOut(); }} />
      <MenuSheet open={companies} onClose={() => setCompanies(false)} title="Company" items={me.companies.map((x) => ({ label: x.name, sub: x.code ?? undefined, selected: x.id === me.user.activeClientId, onPress: () => { pickCompany(x.id).then(() => { say(x.name); router.navigate('/'); }).catch((e) => say(e.message, { bad: true })); } }))} />
    </Screen>
  );
}

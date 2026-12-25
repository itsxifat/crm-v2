/** Any list in `LISTS`: search, filter chips, a summary, paging. */
import { useMemo, useState, type ReactNode } from 'react';
import { View } from 'react-native';
import { useRouter } from 'expo-router';
import { Plus } from 'lucide-react-native';
import { space } from '@/theme';
import { usePages, useGet } from '@/lib/query';
import { useSession } from '@/lib/session';
import type { Rec } from '@/lib/api';
import { count, money, monthName, shortMoney } from '@/lib/format';
import { LISTS, type ListDef } from '@/modules/lists';
import { webRoute } from '@/modules/catalogue';
import { Bar, Chips, CountUp, Empty, Fab, IconButton, ListScreen, Rise, Row, SearchField, T, useSettled } from '@/ui';

export function ListOf({ name, back = true, title, over, fab, params }: { name: string; back?: boolean; title?: string; over?: ReactNode; fab?: boolean; params?: Rec }) {
  const def = LISTS[name] as ListDef;
  const router = useRouter();
  const { can } = useSession();
  const [q, setQ] = useState('');
  const [pick, setPick] = useState<Rec>({});
  const settled = useSettled(q.trim());
  const query = usePages(def.path, { ...def.params, ...params, ...pick, [def.searchKey ?? 'search']: settled });
  const pages = query.data?.pages;
  const items = useMemo<Rec[]>(() => (pages ?? []).flatMap((p: Rec) => (def.rows ? def.rows(p) : p.data ?? [])), [pages, def]);
  const first = pages?.[0] as Rec | undefined;
  const filtered = !!settled || Object.values(pick).some(Boolean);
  const add = def.create && can(def.create.perm) ? def.create : null;
  const create = () => add && router.push((add.form ? `/form/${add.form}` : webRoute(add.web!, add.label)) as any);
  const header = (
    <View style={{ gap: 12, paddingBottom: 10 }}>
      {over}
      {def.search !== false && <View style={{ paddingHorizontal: space.gutter }}><SearchField value={q} onChange={setQ} placeholder={def.search || 'Search'} /></View>}
      {def.filters?.map((f) => <Chips key={f.key} options={f.options} value={pick[f.key] ?? null} onChange={(v) => setPick((p) => ({ ...p, [f.key]: v }))} />)}
      {def.head && !filtered && first && <Head kind={def.head} first={first} />}
    </View>
  );
  return (
    <ListScreen
      title={title ?? def.title} back={back} header={header} items={items} keyOf={(r) => String(r.id ?? r._id)} query={query}
      right={add && !fab ? <IconButton icon={Plus} label={add.label} onPress={create} /> : undefined}
      sticky={add && fab ? <Fab icon={Plus} label={add.label} onPress={create} bottom={18} /> : undefined} footerPad={fab ? 96 : 40}
      divider={space.gutter}
      empty={filtered ? <Empty icon={def.empty.icon} title="Nothing matches" text="Try other words or clear the filter" action="Clear" onAction={() => { setQ(''); setPick({}); }} /> : <Empty {...def.empty} action={add?.label} onAction={create} />}
      render={(r, i) => { const { to, ...row } = def.row(r); return <Rise i={i}><Row {...row} onPress={row.onPress ?? (to ? () => router.push(to as any) : undefined)} /></Rise>; }}
    />
  );
}

function Head({ kind, first }: { kind: NonNullable<ListDef['head']>; first: Rec }) {
  const leads = useGet(kind === 'leads' ? '/api/leads/stats' : null);
  const pad = { paddingHorizontal: space.gutter, paddingTop: 6, paddingBottom: 4, gap: 3 };
  if (kind === 'invoices' && first.stats) {
    const s = first.stats;
    if (!s.billed) return null;
    return <View style={pad}><CountUp value={s.outstanding} format="bdt" size={30} /><T v="small" tone="muted" style={{ marginBottom: 8 }}>unpaid of {money(s.billed)}{s.overdue ? `, ${shortMoney(s.overdue)} overdue` : ''}</T><Bar value={s.collected / s.billed} tone="green" /></View>;
  }
  if (kind === 'accounts' && first.totals?.bdt?.accountCount) {
    const b = first.totals.bdt;
    return <View style={pad}><CountUp value={b.total} format="bdt" size={30} /><T v="small" tone="muted">{[b.bank && `Bank ${shortMoney(b.bank)}`, b.cash && `cash ${shortMoney(b.cash)}`, b.mfs && `mobile wallets ${shortMoney(b.mfs)}`].filter(Boolean).join(', ')}</T></View>;
  }
  if (kind === 'salary' && first.summary) {
    const s = first.summary, all = Math.max(1, s.totalEmployees);
    return <View style={pad}><T v="strong">{first.period ? monthName(first.period) : ''}</T><T v="small" tone="muted" style={{ marginBottom: 8 }}>{s.paidCount} of {s.totalEmployees} paid</T><Bar value={s.paidCount / all} tone="green" /></View>;
  }
  if (kind === 'leads' && leads.data?.data?.total) {
    const s = leads.data.data;
    return <View style={pad}>{!!Number(s.pipelineValue) && <CountUp value={Number(s.pipelineValue)} format="bdt" size={30} />}<T v="small" tone="muted">{count(s.total - s.won - s.lost, 'open lead')}, {s.won} won</T></View>;
  }
  return null;
}

import { useState } from 'react';
import { View } from 'react-native';
import { useRouter } from 'expo-router';
import { ArrowRightLeft, Globe, Inbox, Landmark, LineChart, PieChart } from 'lucide-react-native';
import { radius, space, useColors } from '@/theme';
import type { Rec } from '@/lib/api';
import { useGet } from '@/lib/query';
import { useSession } from '@/lib/session';
import { dayKey, money, monthName, sentence, shortMoney } from '@/lib/format';
import { webRoute } from '@/modules/catalogue';
import { Bar, Bone, Chips, CountUp, Divider, Empty, Group, IconButton, LoadError, MonthBars, Press, Rise, Row, Screen, Section, T } from '@/ui';

const first = (back: number) => { const d = new Date(`${dayKey().slice(0, 7)}-01T00:00:00Z`); d.setUTCMonth(d.getUTCMonth() - back); return d.toISOString().slice(0, 10); };
const SPANS = [{ value: '0', label: 'This month' }, { value: '2', label: '3 months' }, { value: '5', label: '6 months' }, { value: '11', label: '12 months' }];

export default function Finance() {
  const c = useColors();
  const router = useRouter();
  const { can } = useSession();
  const [span, setSpan] = useState('5');
  const q = useGet(`/api/accounts/summary?startDate=${first(Number(span))}&endDate=${dayKey()}`, { placeholderData: (old: any) => old });
  const s = q.data?.data as Rec | undefined;
  const links = ([[Landmark, 'Accounts', '/list/accounts', ['finance.accounts.view', 'finance.accounts.manage', 'finance.accounts.reconcile']], [ArrowRightLeft, 'Transactions', '/list/transactions', 'finance.transactions.view'], [Inbox, 'Requests', '/list/expenses', 'finance.payments.request'], [LineChart, 'Profit & loss', webRoute('/admin/accounts?tab=pl', 'Profit & loss'), 'finance.reports.view']] as const).filter(([, , , p]) => can(p as any));
  const months = (s?.monthlyData ?? []).map((m: Rec) => ({ label: monthName(m.month), value: Math.round(m.income - m.expense) }));
  const spend = [...(s?.expenseByCategory ?? [])].map((x: Rec) => ({ name: sentence(x.category ?? x.name ?? x.label), value: Number(x.amount ?? x.total ?? x.value) || 0 })).sort((a, b) => b.value - a.value).slice(0, 5);
  const most = Math.max(1, ...spend.map((x) => x.value));
  return (
    <Screen title="Finance" onRefresh={q.refetch} right={<IconButton icon={Globe} label="Open the full page" onPress={() => router.push(webRoute('/admin/accounts', 'Finance') as any)} />}>
      <Chips options={SPANS} value={span} onChange={(v) => v && setSpan(v)} />
      {q.isError && !s ? <LoadError error={q.error} retry={q.refetch} /> : !s ? <View style={{ padding: space.gutter, gap: 14 }}><Bone w="55%" h={40} /><Bone h={150} r={16} /></View> : (
        <>
          <View style={{ paddingHorizontal: space.gutter, paddingTop: 20, gap: 4 }}>
            <T v="label" tone="muted" style={{ fontWeight: '400' }}>{s.netProfit < 0 ? 'Loss' : 'Profit'}</T>
            <CountUp value={s.netProfit} format="bdt" size={40} color={s.netProfit < 0 ? c.danger : undefined} />
          </View>
          <View style={{ paddingHorizontal: space.gutter, marginTop: 16, gap: 14 }}>
            {([['Income', s.totalRevenue, 'green'], ['Spending', s.totalExpenses, 'red']] as const).map(([label, v, tone]) => (
              <View key={label} style={{ gap: 7 }}><View style={{ flexDirection: 'row', justifyContent: 'space-between' }}><T v="label">{label}</T><T v="label" num>{money(v)}</T></View><Bar value={v / Math.max(1, s.totalRevenue, s.totalExpenses)} tone={tone} height={8} /></View>
            ))}
          </View>
          <View style={{ flexDirection: 'row', gap: 10, paddingHorizontal: space.gutter, marginTop: 24 }}>
            {links.map(([Icon, label, to]) => <Press key={label} haptic scale={0.94} onPress={() => router.push(to as any)} accessibilityLabel={label} style={{ flex: 1, alignItems: 'center', gap: 7, paddingVertical: 14, paddingHorizontal: 4, borderRadius: radius.lg, backgroundColor: c.subtle }}><Icon size={20} color={c.text} strokeWidth={1.9} /><T v="small" center numberOfLines={2} maxFontSizeMultiplier={1.15} style={{ fontSize: 12, lineHeight: 15, fontWeight: '500' }}>{label}</T></Press>)}
          </View>
          {months.length > 1 && <Section title="By month"><View style={{ paddingHorizontal: space.gutter }}><MonthBars key={span} data={months} format={(n) => shortMoney(n)} tone="green" /></View></Section>}
          {!!s.funds?.accounts?.length && <Section title="In the accounts" action="All" onAction={() => router.push('/list/accounts' as any)}><Group>{s.funds.accounts.slice(0, 5).map((a: Rec, i: number) => <View key={a.id ?? a._id ?? i}>{i > 0 && <Divider inset={20} />}<Row title={a.name} sub={sentence(a.type)} meta={money(a.balance, a.currency)} /></View>)}</Group></Section>}
          {!!s.outstandingReceivables && <Section title="Owed to us"><Row title="Unpaid invoices" meta={money(s.outstandingReceivables)} chevron onPress={() => router.push('/list/invoices' as any)} /></Section>}
          {!!spend.length && <Section title="Where it went"><View style={{ paddingHorizontal: space.gutter, gap: 14 }}>{spend.map((x, i) => <Rise key={x.name} i={i} style={{ gap: 7 }}><View style={{ flexDirection: 'row', justifyContent: 'space-between' }}><T v="label">{x.name}</T><T v="label" num>{money(x.value)}</T></View><Bar value={x.value / most} tone="neutral" /></Rise>)}</View></Section>}
          {!s.incomeCount && !s.expenseCount && <Empty icon={PieChart} title="Nothing booked in this time" />}
        </>
      )}
    </Screen>
  );
}

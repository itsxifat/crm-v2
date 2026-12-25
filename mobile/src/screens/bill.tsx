/** An invoice as a document: used by staff and by the client portal. */
import { View } from 'react-native';
import { space, useColors } from '@/theme';
import type { Rec } from '@/lib/api';
import { date, daysFromToday, money } from '@/lib/format';
import { Badge, Bar, CountUp, Divider, Group, Section, T } from '@/ui';

export const owedOn = (i: Rec) => Math.max(0, i.due ?? (i.total + (i.debitedAmount ?? 0) - (i.creditedAmount ?? 0) - (i.paidAmount ?? 0) - (i.withheldVds ?? 0) - (i.withheldTds ?? 0)));
export const isLate = (i: Rec) => owedOn(i) > 0.01 && !['DRAFT', 'CANCELLED', 'PAID'].includes(i.status) && !!i.dueDate && daysFromToday(i.dueDate) < 0;

export function BillTop({ i }: { i: Rec }) {
  const due = owedOn(i), late = isLate(i), paid = i.status === 'PAID';
  const left = i.dueDate ? daysFromToday(i.dueDate) : 0;
  return (
    <View style={{ paddingHorizontal: space.gutter, gap: 10, paddingBottom: 6 }}>
      {i.currency === 'BDT' || !i.currency ? <CountUp value={paid ? i.total : due} format="bdt" size={38} /> : <T v="display" num>{money(paid ? i.total : due, i.currency)}</T>}
      <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
        <Badge value={late ? 'OVERDUE' : i.status} />
        <T v="label" tone={late ? 'danger' : 'muted'} style={{ fontWeight: '400', flex: 1 }}>{paid ? `Paid ${date(i.paidAt)}` : i.status === 'CANCELLED' ? '' : left < 0 ? `${-left} ${left === -1 ? 'day' : 'days'} late` : left === 0 ? 'Due today' : `Due ${date(i.dueDate)}`}</T>
      </View>
      {i.paidAmount > 0 && !paid && <View style={{ gap: 6, marginTop: 4 }}><Bar value={i.paidAmount / i.total} tone="green" height={8} /><T v="small" tone="muted">{money(i.paidAmount, i.currency)} paid of {money(i.total, i.currency)}</T></View>}
    </View>
  );
}
export function BillLines({ i }: { i: Rec }) {
  const c = useColors();
  const sums = ([['Subtotal', i.subtotal], ['Discount', i.discount ? -i.discount : 0], ['SD', i.sdAmount], ['VAT', i.vatAmount || i.taxAmount]] as [string, number][]).filter(([, v]) => v);
  return (
    <Section title="Items">
      <Group>
        {(i.items ?? []).map((x: Rec, n: number) => (
          <View key={n}>{n > 0 && <Divider inset={16} />}
            <View style={{ flexDirection: 'row', gap: 14, paddingHorizontal: 16, paddingVertical: 12 }}>
              <View style={{ flex: 1, gap: 2 }}><T v="label">{x.description}</T>{x.quantity !== 1 && <T v="small" tone="muted">{x.quantity} × {money(x.rate, i.currency)}</T>}</View><T v="label" num>{money(x.amount, i.currency)}</T>
            </View></View>
        ))}
        <View style={{ borderTopWidth: 1, borderColor: c.line, paddingHorizontal: 16, paddingVertical: 12, gap: 8 }}>
          {sums.length > 1 && sums.map(([l, v]) => <View key={l} style={{ flexDirection: 'row', justifyContent: 'space-between' }}><T v="label" tone="muted" style={{ fontWeight: '400' }}>{l}</T><T v="label" num>{money(v, i.currency)}</T></View>)}
          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}><T v="strong">Total</T><T v="strong" num>{money(i.total, i.currency)}</T></View>
        </View>
      </Group>
    </Section>
  );
}

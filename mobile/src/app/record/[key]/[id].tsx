/** Records that need reading and a decision, but not a page design of their own. */
import { useState } from 'react';
import { View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Ellipsis, FileDown, Globe, SearchX } from 'lucide-react-native';
import { radius, space } from '@/theme';
import { api, fileUrl, type Rec } from '@/lib/api';
import { refreshAll, useGet } from '@/lib/query';
import { useSession } from '@/lib/session';
import { date, money, sentence } from '@/lib/format';
import { webRoute } from '@/modules/catalogue';
import { unitName } from '@/modules/lists';
import { Avatar, Badge, Button, Divider, Empty, Facts, IconButton, MenuSheet, RemoteImage, Row, Screen, Section, T, useOverlay } from '@/ui';
import { Contact, Loaded } from '@/screens/parts';
import { MoneyForm } from '@/screens/money';

type Fact = [string, any];
type Def = {
  path: string; web: (r: Rec) => string; title: (r: Rec) => string; sub?: (r: Rec) => string | null; avatar?: (r: Rec) => Rec; status?: (r: Rec) => string | null | undefined;
  amount?: (r: Rec) => string; facts: (r: Rec) => Fact[]; contact?: (r: Rec) => { phone?: string | null; email?: string | null }; files?: (r: Rec) => [string, string | null][]; notes?: (r: Rec) => string | null; pdf?: (r: Rec) => string | null;
  lines?: (r: Rec) => Rec[];
};
const expense = (web: string): Def => ({
  path: '/api/expenses', web: (r) => `${web}${web.includes('?') ? '&' : '?'}expense=${r.id}`, title: (r) => r.title, sub: (r) => r.expenseId, status: (r) => r.status, amount: (r) => money(r.amount, r.currency),
  facts: (r) => [['Paid to', r.payee?.name ?? r.paidToName], ['Category', sentence(r.category)], ['Date', date(r.date)], ['Project', r.projectId?.name], ['Charged to', unitName(r.unit)], ['Asked by', r.submittedBy?.name], ['Paid on', date(r.paidAt)], ['Paid from', r.accountId?.name], ['Transaction ID', r.paymentTxnId], ['Reviewed by', r.reviewedBy?.name], ['Reason', r.status === 'REJECTED' ? r.reviewNote : null]],
  files: (r) => [['Receipt', r.invoiceUrl ?? r.receiptUrl], ['Proof of payment', r.paymentProofUrl], ['Signed voucher', r.signedInvoiceUrl]], notes: (r) => r.notes, pdf: (r) => (['PAID', 'AUTHORIZED'].includes(r.status) && web.startsWith('/admin/accounts') ? `/api/expenses/${r.id}/voucher` : null),
});
const DEFS: Record<string, Def> = {
  expenses: expense('/admin/accounts?tab=requests'), 'my-expenses': expense('/admin/my-expenses'),
  employees: {
    path: '/api/employees', web: (r) => `/admin/employees/${r.id}`, title: (r) => r.userId?.name ?? r.employeeId, sub: (r) => [r.designation ?? r.position, r.department].filter(Boolean).join(', '), avatar: (r) => ({ name: r.userId?.name, uri: r.photo ?? r.userId?.avatar }),
    contact: (r) => ({ phone: r.userId?.phone ?? r.phone ?? r.companyPhone, email: r.userId?.email }), status: (r) => (r.resigned ? 'RESIGNED' : r.isActive ? 'ACTIVE' : 'ON_HOLD'),
    facts: (r) => [['Employee ID', r.employeeId], ['Phone', r.userId?.phone ?? r.phone], ['Email', r.userId?.email], ['Joined', date(r.hireDate, { year: 'always' })], ['Salary', typeof r.salary === 'number' ? money(r.salary) : null], ['Tasks done', r.totalTasks ? `${r.completedTasks} of ${r.totalTasks}` : null], ['Blood group', r.bloodGroup], ['Address', typeof r.address === 'string' ? r.address : null], ['Left', date(r.resignDate)]],
  },
  quotations: {
    path: '/api/quotations', web: (r) => `/admin/quotations/${r.id}`, title: (r) => r.recipientCompany || r.recipientName || r.quotationNumber, sub: (r) => r.quotationNumber, status: (r) => r.status, amount: (r) => money(r.total, r.currency),
    contact: (r) => ({ phone: r.recipientPhone, email: r.recipientEmail }), lines: (r) => r.items ?? [], pdf: (r) => `/api/quotations/${r.id}/pdf`, notes: (r) => r.notes,
    facts: (r) => [['For', r.recipientName], ['Written', date(r.issueDate ?? r.createdAt)], ['Valid until', date(r.validUntil ?? r.expiryDate)], ['Sent', date(r.sentAt)]],
  },
  vendors: { path: '/api/vendors', web: (r) => `/admin/vendors/${r.id}`, title: (r) => r.company, sub: (r) => r.serviceType, avatar: (r) => ({ name: r.company, square: true }), contact: (r) => r, facts: (r) => [['Contact', r.contactName], ['Phone', r.phone], ['Email', r.email], ['Address', r.address], ['BIN', r.bin], ['TIN', r.tin], ['Added', date(r.createdAt)]] },
  freelancers: {
    path: '/api/freelancers', web: (r) => `/admin/freelancers/${r.id}`, title: (r) => r.agencyInfo?.agencyName ?? r.userId?.name ?? 'Freelancer', sub: (r) => r.skills, avatar: (r) => ({ name: r.userId?.name, uri: r.userId?.avatar }), contact: (r) => ({ phone: r.phone ?? r.userId?.phone, email: r.userId?.email }), status: (r) => r.kyc?.status ?? r.profileStatus,
    facts: (r) => [['Phone', r.phone ?? r.userId?.phone], ['Email', r.userId?.email], ['Paid in', r.paymentCurrency], ['Added', date(r.createdAt)]],
  },
  assets: {
    path: '/api/inventory/assets', web: (r) => `/admin/inventory/assets/${r.id}`, title: (r) => r.name, sub: (r) => r.assetTag, status: (r) => r.status,
    facts: (r) => [['With', r.assignedEmployeeId?.userId?.name ?? r.assignee?.name], ['Location', r.locationId?.name ?? r.location?.name], ['Category', r.categoryId?.name ?? r.category?.name], ['Serial number', r.serialNumber], ['Brand', [r.brand, r.model].filter(Boolean).join(' ')], ['Condition', sentence(r.condition)], ['Bought', date(r.purchaseDate)], ['Cost', typeof r.purchaseCost === 'number' ? money(r.purchaseCost) : null], ['Warranty until', date(r.warrantyExpiry ?? r.warrantyUntil)]], notes: (r) => r.notes,
  },
};

export default function RecordPage() {
  const { key, id } = useLocalSearchParams<{ key: string; id: string }>();
  const def = DEFS[key!];
  const query = useGet(def ? `${def.path}/${id}` : null);
  if (!def) return <Screen><Empty icon={SearchX} title="Page not found" /></Screen>;
  return <Loaded query={query}>{(d) => <Page def={def} name={key!} r={{ ...(d.data.asset ?? d.data), id }} reload={query.refetch} />}</Loaded>;
}
function Page({ def, name, r, reload }: { def: Def; name: string; r: Rec; reload: () => Promise<any> }) {
  const router = useRouter();
  const { can } = useSession();
  const { say } = useOverlay();
  const [menu, setMenu] = useState(false), [paying, setPaying] = useState<Rec | null>(null), [busy, setBusy] = useState(false);
  const title = def.title(r), status = def.status?.(r), av = def.avatar?.(r), pdf = def.pdf?.(r);
  const files = (def.files?.(r) ?? []).filter((f): f is [string, string] => !!f[1]);
  const isExpense = name === 'expenses' || name === 'my-expenses';
  const decides = name === 'expenses' && r.status === 'PENDING' && can('finance.payments.confirm');
  const web = (to: string, t = title) => router.push(webRoute(to, t) as any);
  const after = () => { refreshAll(def.path, '/api/mobile', '/api/dashboard'); return reload(); };
  async function moveQuote(s: string) { setBusy(true); try { await api.patch(`/api/quotations/${r.id}/status`, { status: s }); say(sentence(s)); await after(); } catch (e) { say((e as Error).message, { bad: true }); } setBusy(false); }
  const quote = name === 'quotations' && can('sales.quotations.update');
  const footer = decides ? <Button label="Record payment" grow onPress={() => setPaying({ kind: 'EXPENSE', id: r.id, title: r.title, amount: r.amount, currency: r.currency, link: `/admin/accounts?tab=requests&expense=${r.id}` })} />
    : quote && r.status === 'DRAFT' ? <Button label="Mark as sent" grow busy={busy} onPress={() => moveQuote('SENT')} />
      : quote && r.status === 'SENT' ? <><Button label="Rejected" kind="secondary" grow disabled={busy} onPress={() => moveQuote('REJECTED')} /><Button label="Accepted" grow busy={busy} onPress={() => moveQuote('ACCEPTED')} /></> : undefined;
  const items = [
    pdf && { label: 'Printable copy', icon: FileDown, onPress: () => web(pdf) }, { label: 'Open the full page', icon: Globe, onPress: () => web(def.web(r)) },
  ].filter(Boolean) as any[];
  return (
    <Screen title={title} sub={def.sub?.(r)} onRefresh={after} titleRight={av ? <Avatar name={av.name} uri={av.uri} square={av.square} size={56} /> : undefined} right={<IconButton icon={Ellipsis} label="More" onPress={() => setMenu(true)} />} footer={footer}>
      {(def.amount || status) && <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: space.gutter, marginBottom: 14 }}>{def.amount && <T v="display" num style={{ flexShrink: 1 }}>{def.amount(r)}</T>}{!!status && <Badge value={status} />}</View>}
      {def.contact && <Contact {...def.contact(r)} />}
      <Facts items={def.facts(r) as any} />
      {!!def.lines?.(r).length && <Section title="Items">{def.lines(r).map((x, i) => <View key={i}>{i > 0 && <Divider />}<Row title={x.description ?? x.title} lines={3} sub={x.quantity > 1 ? `${x.quantity} × ${money(x.rate ?? x.unitPrice, r.currency)}` : null} meta={money(x.amount, r.currency)} /></View>)}</Section>}
      {!!def.notes?.(r) && <Section title="Notes"><T selectable style={{ paddingHorizontal: space.gutter }}>{def.notes(r)}</T></Section>}
      {files.map(([label, url]) => (
        <Section key={label} title={label}>
          <View style={{ paddingHorizontal: space.gutter }}>
            {/\.(jpe?g|png|webp)(\?|$)/i.test(url) ? <RemoteImage uri={fileUrl(url)!} style={{ width: '100%', height: 260, borderRadius: radius.lg }} contentFit="cover" /> : <Button kind="secondary" icon={FileDown} label="Open the document" onPress={() => web(url, label)} />}
          </View>
        </Section>
      ))}
      <MenuSheet open={menu} onClose={() => setMenu(false)} items={items} />
      {isExpense && <MoneyForm item={paying} onClose={() => setPaying(null)} onDone={(what) => { setPaying(null); say(what); after(); }} />}
    </Screen>
  );
}

import { useState } from 'react';
import { Share, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Ban, Ellipsis, FileDown, Globe, Send, Share2 } from 'lucide-react-native';
import { space } from '@/theme';
import { api, type Rec } from '@/lib/api';
import { refreshAll, useGet } from '@/lib/query';
import { useSession } from '@/lib/session';
import { count, date, money } from '@/lib/format';
import { webRoute } from '@/modules/catalogue';
import { Button, Facts, IconButton, MenuSheet, Row, Screen, Section, useOverlay } from '@/ui';
import { Loaded } from '@/screens/parts';
import { BillLines, BillTop, owedOn } from '@/screens/bill';

export default function Invoice() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const query = useGet(`/api/invoices/${id}`);
  return <Loaded query={query} title="Invoice">{(d) => <Page i={d.data} reload={query.refetch} />}</Loaded>;
}
function Page({ i, reload }: { i: Rec; reload: () => Promise<any> }) {
  const router = useRouter();
  const { can } = useSession();
  const { say, ask } = useOverlay();
  const [menu, setMenu] = useState(false), [busy, setBusy] = useState<string | null>(null);
  const sends = can('sales.invoices.send');
  const pay = useGet(sends ? `/api/invoices/${i.id}/payment-link` : null);
  const link = pay.data?.data;
  const after = () => { refreshAll('/api/invoices', '/api/dashboard', '/api/projects'); return reload(); };
  const who = i.clientId?.company || i.clientId?.userId?.name || 'the customer';
  const run = (key: string, fn: () => Promise<void>) => async () => { setBusy(key); try { await fn(); } catch (e) { say((e as Error).message, { bad: true }); } setBusy(null); };
  const send = run('send', async () => {
    if (!(await ask({ title: `Send to ${who}?`, text: i.clientId?.userId?.email ? `By email to ${i.clientId.userId.email}` : undefined, yes: 'Send' }))) return;
    const r = await api.post(`/api/invoices/${i.id}/send`); say(r.sentTo ? `Sent to ${r.sentTo}` : 'Sent'); await after();
  });
  const share = run('share', async () => {
    const url = link?.link?.url ?? (await api.post(`/api/invoices/${i.id}/payment-link`)).data?.url;
    if (!url) throw new Error('There is no link to share yet');
    await Share.share({ message: `${i.invoiceNumber}, ${money(owedOn(i), i.currency)}\n${url}` }); pay.refetch();
  });
  const cancel = run('cancel', async () => {
    if (!(await ask({ title: `Cancel ${i.invoiceNumber}?`, yes: 'Cancel invoice', danger: true }))) return;
    await api.patch(`/api/invoices/${i.id}/status`, { status: 'CANCELLED' }); say('Invoice cancelled'); await after();
  });
  const live = !['CANCELLED', 'PAID'].includes(i.status);
  const canLink = sends && live && i.status !== 'DRAFT' && link?.enabled && link?.payable;
  const items = [
    { label: 'Printable copy', icon: FileDown, onPress: () => router.push(webRoute(`/api/invoices/${i.id}/pdf`, i.invoiceNumber) as any) },
    { label: 'Open the full page', icon: Globe, onPress: () => router.push(webRoute(`/admin/invoices/${i.id}`, i.invoiceNumber) as any) },
    ...(can('sales.invoices.update') && ['DRAFT', 'SENT', 'OVERDUE'].includes(i.status) && !i.paidAmount ? [{ label: 'Cancel invoice', icon: Ban, danger: true, onPress: cancel }] : []),
  ];
  return (
    <Screen title={i.invoiceNumber} onRefresh={after} right={<IconButton icon={Ellipsis} label="More" onPress={() => setMenu(true)} />}
      footer={sends && live ? <>{canLink && <Button label="Payment link" icon={Share2} kind="secondary" grow busy={busy === 'share'} onPress={share} />}<Button label={i.status === 'DRAFT' ? 'Send' : 'Send again'} icon={Send} grow busy={busy === 'send'} onPress={send} /></> : undefined}>
      <BillTop i={i} />
      <View style={{ marginTop: 14 }}>
        <Facts items={[
          ['Customer', who, can('sales.customers.view') && i.clientId?.id ? () => router.push(`/client/${i.clientId.id}` as any) : undefined], ['Project', i.projectId?.name, can('projects.view') && i.projectId?.id ? () => router.push(`/project/${i.projectId.id}` as any) : undefined],
          ['Issued', date(i.issueDate)], ['Due', date(i.dueDate)], ['Withheld VAT', i.withheldVds ? money(i.withheldVds) : null], ['Withheld tax', i.withheldTds ? money(i.withheldTds) : null], ['Payment link', link?.link ? `Opened ${count(link.link.views, 'time')}` : null],
        ]} />
      </View>
      <BillLines i={i} />
      {!!link?.payments?.length && <Section title="Online payments">{link.payments.map((p: Rec) => <Row key={p.id ?? p._id} title={money(p.amount, p.currency)} sub={date(p.createdAt)} badge={p.status} />)}</Section>}
      {!!i.notes && <Section title="Notes"><Row title={i.notes} lines={8} /></Section>}
      <View style={{ height: space.lg }} />
      <MenuSheet open={menu} onClose={() => setMenu(false)} items={items} />
    </Screen>
  );
}

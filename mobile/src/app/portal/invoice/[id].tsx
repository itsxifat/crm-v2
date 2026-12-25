import { useEffect, useRef, useState } from 'react';
import { AppState, Linking, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { CreditCard, FileDown } from 'lucide-react-native';
import { api, type Rec } from '@/lib/api';
import { refreshAll, useGet } from '@/lib/query';
import { date } from '@/lib/format';
import { webRoute } from '@/modules/catalogue';
import { Button, Facts, IconButton, Screen, useOverlay } from '@/ui';
import { Loaded } from '@/screens/parts';
import { BillLines, BillTop, owedOn } from '@/screens/bill';

export default function PortalInvoice() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const query = useGet(`/api/client/invoices/${id}`);
  return <Loaded query={query} title="Invoice">{(d) => <Page i={d.data} online={d.online} />}</Loaded>;
}
function Page({ i, online }: { i: Rec; online?: Rec }) {
  const router = useRouter();
  const { say } = useOverlay();
  const [busy, setBusy] = useState(false);
  const left = useRef(false);
  const reload = () => refreshAll('/api/client');
  // Back from the payment page in the browser: the invoice may be paid by now.
  useEffect(() => { const s = AppState.addEventListener('change', (x) => { if (x === 'active' && left.current) { left.current = false; reload(); } }); return () => s.remove(); }, []);
  async function pay() { setBusy(true); try { const { url } = await api.post(`/api/client/invoices/${i.id}/checkout`); left.current = true; await Linking.openURL(url); } catch (e) { say((e as Error).message, { bad: true }); } setBusy(false); }
  const open = owedOn(i) > 0.01 && !['PAID', 'CANCELLED', 'DRAFT'].includes(i.status);
  return (
    <Screen title={i.invoiceNumber} onRefresh={reload} right={<IconButton icon={FileDown} label="Printable copy" onPress={() => router.push(webRoute(`/api/client/invoices/${i.id}/pdf`, i.invoiceNumber) as any)} />}
      footer={open ? <><Button label="I have paid" kind={online?.payable ? 'secondary' : 'primary'} grow onPress={() => router.push(webRoute(`/client/invoices/${i.id}`, i.invoiceNumber) as any)} />{online?.enabled && online.payable && <Button label="Pay now" icon={CreditCard} grow busy={busy} onPress={pay} />}</> : undefined}>
      <BillTop i={i} />
      <View style={{ marginTop: 14 }}><Facts items={[['Project', i.projectId?.name, i.projectId?.id ? () => router.push(`/portal/project/${i.projectId.id}` as any) : undefined], ['Issued', date(i.issueDate)], ['Due', date(i.dueDate)]]} /></View>
      <BillLines i={i} />
    </Screen>
  );
}

/** Recording that money moved: paying a request, or confirming a client's payment. */
import { useEffect, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useRouter } from 'expo-router';
import { space } from '@/theme';
import { ApiError, api, type Rec } from '@/lib/api';
import { useGet } from '@/lib/query';
import { dayKey, money, sentence } from '@/lib/format';
import { reject } from '@/lib/haptics';
import { webRoute } from '@/modules/catalogue';
import { Button, DateField, Field, PhotoField, Select, Sheet, T, type Option } from '@/ui';

export function MoneyForm({ item, onClose, onDone }: { item: Rec | null; onClose: () => void; onDone: (what: string) => void }) {
  const [shown, setShown] = useState<Rec | null>(null);
  useEffect(() => { if (item) setShown(item); }, [item]);
  const i = item ?? shown;
  return i ? <Inner key={i.id} i={i} open={!!item} onClose={onClose} onDone={onDone} /> : null;
}
function Inner({ i, open, onClose, onDone }: { i: Rec; open: boolean; onClose: () => void; onDone: (what: string) => void }) {
  const paying = i.kind === 'EXPENSE';
  const router = useRouter();
  const accounts = useGet<{ data: Rec[] }>('/api/finance/accounts/options');
  const config = useGet('/api/config');
  // The day is never assumed: whoever records the payment picks it.
  const [v, setV] = useState<Rec>({ day: !paying && i.paymentDate ? dayKey(i.paymentDate) : null, accountId: i.accountId ?? null, method: null, txn: '', proof: null, bdt: '' });
  const [err, setErr] = useState<Rec>({});
  const [busy, setBusy] = useState(false);
  const set = (k: string) => (x: any) => { setV((o) => ({ ...o, [k]: x })); setErr((e) => ({ ...e, [k]: null })); };
  const list = (accounts.data?.data ?? []) as Rec[];
  const from: Option[] = list.map((a) => ({ value: a.id, label: a.name, sub: [sentence(a.type), money(a.balance, a.currency)].filter(Boolean).join(', ') }));
  const foreign = (i.currency ?? 'BDT') !== 'BDT';
  async function save() {
    const e: Rec = {};
    if (!v.day) e.day = 'Choose the date';
    if (from.length && !v.accountId) e.accountId = 'Choose the account';
    if (paying && !v.method) e.method = 'Choose how it was paid';
    if (paying && !v.txn.trim() && !v.proof) e.txn = 'Add a transaction ID or a photo of the proof';
    if (foreign && !Number(v.bdt)) e.bdt = 'Enter the amount in taka';
    setErr(e);
    if (Object.keys(e).length) { reject(); return; }
    setBusy(true);
    try {
      if (paying) await api.patch(`/api/expenses/${i.id}`, { action: 'pay', paidAt: v.day, paymentMethod: v.method, accountId: v.accountId, paymentTxnId: v.txn.trim() || null, paymentProofUrl: v.proof, ...(foreign && { amountBDT: Number(v.bdt) }) });
      else await api.patch(`/api/project-payments/${i.id}`, { action: 'confirm', paymentDate: v.day, accountId: v.accountId, txnId: v.txn.trim() || null, ...(foreign && { amountBDT: Number(v.bdt) }) });
      onDone(paying ? 'Payment recorded' : 'Payment confirmed');
    } catch (x) {
      const f = { paidAt: 'day', paymentDate: 'day', accountId: 'accountId', paymentTxnId: 'txn', txnId: 'txn', paymentMethod: 'method', amountBDT: 'bdt' }[String((x as ApiError).body?.field)] ?? 'form';
      setErr({ [f]: (x as Error).message }); reject();
    } finally { setBusy(false); }
  }
  return (
    <Sheet open={open} onClose={onClose} title={paying ? 'Record payment' : 'Confirm payment'} footer={<Button label={paying ? 'Record payment' : 'Confirm payment'} grow busy={busy} onPress={save} />}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingHorizontal: space.gutter, gap: 16, paddingBottom: 8 }}>
        <View><T v="title" num>{money(i.amount, i.currency)}</T><T v="label" tone="muted" style={{ fontWeight: '400' }}>{i.title}</T></View>
        <DateField label={paying ? 'Paid on' : 'Received on'} value={v.day} onChange={set('day')} max={dayKey()} error={err.day} />
        {!!from.length && <Select label={paying ? 'Paid from' : 'Received in'} options={from} value={v.accountId} onChange={set('accountId')} error={err.accountId} />}
        {paying && <Select label="Method" options={config.data?.data?.paymentMethods ?? []} value={v.method} onChange={set('method')} error={err.method} />}
        {foreign && <Field label="Amount in taka" prefix="৳" keyboardType="decimal-pad" value={v.bdt} onChangeText={set('bdt')} error={err.bdt} />}
        <Field label="Transaction ID" value={v.txn} onChangeText={set('txn')} error={err.txn} optional={!paying} autoCapitalize="characters" />
        {paying && <PhotoField label="Proof of payment" value={v.proof} onChange={set('proof')} optional />}
        {err.form && <T v="label" tone="danger" accessibilityLiveRegion="polite">{err.form}</T>}
        <Button size="sm" kind="ghost" label="Tax or cheque details" onPress={() => { onClose(); setTimeout(() => router.push(webRoute(i.link, paying ? 'Payment request' : 'Client payment') as any), 200); }} />
      </ScrollView>
    </Sheet>
  );
}

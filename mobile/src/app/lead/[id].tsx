import { useState } from 'react';
import { View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { CalendarClock, Ellipsis, Mail, MessageSquare, Pencil, Phone, StickyNote, Trash2, UserPlus, Users } from 'lucide-react-native';
import { space, useColors } from '@/theme';
import { ApiError, api, type Rec } from '@/lib/api';
import { refreshAll, useGet } from '@/lib/query';
import { useSession } from '@/lib/session';
import { labelOf } from '@/lib/status';
import { ago, date, money, relDay, sentence } from '@/lib/format';
import { LEAD_STATUS } from '@/modules/lists';
import { Badge, Button, Chips, DateField, Empty, Facts, Field, IconButton, MenuSheet, Rise, Screen, Section, Sheet, T, useBack, useOverlay } from '@/ui';
import { Contact, Loaded, Steps } from '@/screens/parts';

const PATH = LEAD_STATUS.filter((s) => s !== 'LOST');
const KINDS = [{ value: 'call', label: 'Call' }, { value: 'meeting', label: 'Meeting' }, { value: 'email', label: 'Email' }, { value: 'note', label: 'Note' }];
const ICON: Record<string, any> = { call: Phone, meeting: Users, email: Mail, note: StickyNote };

export default function Lead() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const query = useGet(`/api/leads/${id}`);
  return <Loaded query={query} title="Lead">{(d) => <Page l={d.data} reload={query.refetch} />}</Loaded>;
}
function Page({ l, reload }: { l: Rec; reload: () => Promise<any> }) {
  const c = useColors();
  const router = useRouter();
  const back = useBack();
  const { can } = useSession();
  const { say, ask } = useOverlay();
  const [menu, setMenu] = useState(false), [stage, setStage] = useState(false), [log, setLog] = useState(false), [convert, setConvert] = useState(false), [lost, setLost] = useState(false);
  const [now, setNow] = useState<string | null>(null);
  const edit = can('sales.leads.update');
  const status = now ?? l.status;
  const after = () => { refreshAll('/api/leads', '/api/mobile/home', '/api/dashboard'); return reload(); };
  async function save(body: Rec, said: string) { try { await api.put(`/api/leads/${l.id}`, body); say(said); await after(); return true; } catch (e) { say((e as Error).message, { bad: true }); return false; } }
  async function move(to: string) { if (to === 'LOST') { setLost(true); return; } setNow(to); await save({ status: to }, labelOf(to)); setNow(null); }
  async function remove() {
    if (!(await ask({ title: `Delete ${l.name}?`, yes: 'Delete', danger: true }))) return;
    try { await api.del(`/api/leads/${l.id}`); refreshAll('/api/leads', '/api/mobile/home'); say('Lead deleted'); back(); } catch (e) { say((e as Error).message, { bad: true }); }
  }
  const mayConvert = edit && can('sales.customers.create') && !l.convertedAt;
  const items = [edit && { label: 'Edit', icon: Pencil, onPress: () => router.push(`/form/lead?id=${l.id}` as any) }, mayConvert && { label: 'Make a customer', icon: UserPlus, onPress: () => setConvert(true) }, can('sales.leads.delete') && { label: 'Delete', icon: Trash2, danger: true, onPress: remove }].filter(Boolean) as any[];
  return (
    <Screen title={l.name} sub={[l.designation, l.company].filter(Boolean).join(', ') || null} onRefresh={after} right={items.length ? <IconButton icon={Ellipsis} label="More" onPress={() => setMenu(true)} /> : undefined}
      footer={edit ? <Button label="Log a call or note" icon={MessageSquare} grow onPress={() => setLog(true)} /> : undefined}>
      <Contact phone={l.phone ?? l.alternativePhone} email={l.email} target={{ type: 'lead', id: l.id }} />
      <Steps steps={PATH} value={status} onPress={edit ? () => setStage(true) : undefined} />
      {status === 'WON' && mayConvert && <Rise style={{ paddingHorizontal: space.gutter, marginTop: 12 }}><Button label="Make a customer" icon={UserPlus} onPress={() => setConvert(true)} /></Rise>}
      <View style={{ marginTop: 16 }}>
        <Facts items={[
          ['Value', l.value ? money(l.value) : null], ['Follow up', l.followUpDate ? relDay(l.followUpDate) : edit ? 'Set a day' : null, edit ? () => router.push(`/form/lead?id=${l.id}` as any) : undefined],
          ['Assigned to', l.assignedToId?.userId?.name ?? 'Nobody'], ['Priority', <Badge key="p" value={l.priority} />], ['Phone', l.phone], ['Email', l.email], ['Service', l.service], ['Source', l.source], ['Location', l.location], ['Lost because', l.lostReason], ['Added', date(l.createdAt)],
        ]} />
      </View>
      {!!l.notes && <Section title="Notes"><T selectable style={{ paddingHorizontal: space.gutter }}>{l.notes}</T></Section>}
      <Section title="History">
        {l.activities?.length ? l.activities.map((a: Rec, i: number) => {
          const Icon = ICON[a.type] ?? StickyNote, last = i === l.activities.length - 1;
          return (
            <Rise key={a.id ?? a._id ?? i} i={i} style={{ flexDirection: 'row', gap: 14, paddingHorizontal: space.gutter }}>
              <View style={{ alignItems: 'center' }}><View style={{ width: 34, height: 34, borderRadius: 17, backgroundColor: c.subtle, alignItems: 'center', justifyContent: 'center' }}><Icon size={16} color={c.text} /></View>{!last && <View style={{ flex: 1, width: 1.5, backgroundColor: c.line, marginVertical: 4 }} />}</View>
              <View style={{ flex: 1, paddingBottom: 20, gap: 2 }}><T v="label">{sentence(a.type)}<T v="small" tone="muted">{`  ${ago(a.createdAt)}`}</T></T><T v="label" style={{ fontWeight: '400' }} selectable>{a.note ?? a.description}</T></View>
            </Rise>);
        }) : <Empty icon={CalendarClock} title="Nothing logged yet" />}
      </Section>
      <MenuSheet open={menu} onClose={() => setMenu(false)} items={items} />
      <MenuSheet open={stage} onClose={() => setStage(false)} title="Stage" items={LEAD_STATUS.map((s) => ({ label: labelOf(s), selected: s === status, danger: s === 'LOST', onPress: () => { if (s !== status) move(s); } }))} />
      <Log open={log} onClose={() => setLog(false)} lead={l} done={after} />
      <Lost open={lost} onClose={() => setLost(false)} save={async (reason) => { if (await save({ status: 'LOST', lostReason: reason || null }, 'Marked as lost')) setLost(false); }} />
      <Convert open={convert} onClose={() => setConvert(false)} lead={l} done={(clientId) => { setConvert(false); after(); refreshAll('/api/clients'); say('Customer added'); if (clientId) router.push(`/client/${clientId}` as any); }} />
    </Screen>
  );
}
function Log({ open, onClose, lead, done }: { open: boolean; onClose: () => void; lead: Rec; done: () => Promise<any> }) {
  const { say } = useOverlay();
  const [kind, setKind] = useState('call'), [note, setNote] = useState(''), [next, setNext] = useState<string | null>(null), [busy, setBusy] = useState(false);
  async function save() {
    setBusy(true);
    try {
      await api.post(`/api/leads/${lead.id}/activities`, { type: kind, note: note.trim() });
      if (next) await api.put(`/api/leads/${lead.id}`, { followUpDate: next });
      setNote(''); setNext(null); onClose(); say('Saved'); await done();
    } catch (e) { say((e as Error).message, { bad: true }); } finally { setBusy(false); }
  }
  return (
    <Sheet open={open} onClose={onClose} title="Log" footer={<Button label="Save" grow busy={busy} disabled={!note.trim()} onPress={save} />}>
      <View style={{ gap: 16 }}><Chips options={KINDS} value={kind} onChange={(v) => setKind(v ?? kind)} />
        <View style={{ paddingHorizontal: space.gutter, gap: 16 }}><Field value={note} onChangeText={setNote} multiline placeholder="What was said" accessibilityLabel="Note" /><DateField label="Follow up on" optional value={next} onChange={setNext} /></View></View>
    </Sheet>
  );
}
function Lost({ open, onClose, save }: { open: boolean; onClose: () => void; save: (reason: string) => Promise<void> }) {
  const [reason, setReason] = useState(''), [busy, setBusy] = useState(false);
  return <Sheet open={open} onClose={onClose} title="Why was it lost?" footer={<Button label="Mark as lost" kind="danger" grow busy={busy} onPress={async () => { setBusy(true); await save(reason.trim()); setBusy(false); }} />}><View style={{ paddingHorizontal: space.gutter }}><Field value={reason} onChangeText={setReason} multiline accessibilityLabel="Reason" /></View></Sheet>;
}
function Convert({ open, onClose, lead, done }: { open: boolean; onClose: () => void; lead: Rec; done: (id: string | null) => void }) {
  const [v, setV] = useState({ name: lead.name ?? '', email: lead.email ?? '', company: lead.company ?? '' });
  const [busy, setBusy] = useState(false), [error, setError] = useState<string | null>(null);
  async function go() {
    setBusy(true); setError(null);
    try { const r = await api.post(`/api/leads/${lead.id}/convert`, { ...v, clientType: v.company.trim() ? 'COMPANY' : 'INDIVIDUAL' }); const x = r.data?.client ?? r.data; done(x?.id ?? x?._id ?? null); } catch (e) { setError((e as ApiError).message); } finally { setBusy(false); }
  }
  const set = (k: keyof typeof v) => (t: string) => setV((o) => ({ ...o, [k]: t }));
  return (
    <Sheet open={open} onClose={onClose} title="Make a customer" footer={<Button label="Add customer" grow busy={busy} disabled={!v.email.includes('@')} onPress={go} />}>
      <View style={{ paddingHorizontal: space.gutter, gap: 16 }}>
        <Field label="Name" value={v.name} onChangeText={set('name')} /><Field label="Company" optional value={v.company} onChangeText={set('company')} />
        <Field label="Email" value={v.email} onChangeText={set('email')} keyboardType="email-address" autoCapitalize="none" hint="They get a password for the client portal here" error={error} />
      </View>
    </Sheet>
  );
}

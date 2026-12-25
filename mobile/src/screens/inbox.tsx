/** Decisions waiting for this person, and what happened. */
import { useEffect, useMemo, useState } from 'react';
import { Linking, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import Animated, { LinearTransition } from 'react-native-reanimated';
import { Banknote, BellOff, CalendarDays, Check, CheckCheck, ClipboardList, Clock, KeyRound, Mail, Megaphone, MessageSquare, PackageCheck, Paperclip, PencilLine, Receipt, Trash2, TrendingUp, X, Bell, Briefcase } from 'lucide-react-native';
import { space, useColors } from '@/theme';
import { ApiError, api, type Rec } from '@/lib/api';
import { refreshAll, queryClient, useGet, usePages } from '@/lib/query';
import { ago, date, money, relDay } from '@/lib/format';
import { resolveLink } from '@/lib/links';
import { webRoute } from '@/modules/catalogue';
import { Avatar, Button, Divider, Empty, Facts, Field, IconButton, ListScreen, Press, Rise, Segmented, Sheet, Swipe, T, useOverlay } from '@/ui';
import { MoneyForm } from './money';

const KIND: Record<string, { icon: any; label: string }> = {
  LEAVE: { icon: Clock, label: 'Leave' }, EXPENSE: { icon: Receipt, label: 'Payment request' }, CLIENT_PAYMENT: { icon: Banknote, label: 'Client payment' },
  SALARY_REVISION: { icon: TrendingUp, label: 'Salary change' }, PASSWORD_RESET: { icon: KeyRound, label: 'Password reset' }, EDIT_REQUEST: { icon: PencilLine, label: 'Edit request' }, TASK: { icon: ClipboardList, label: 'New task' },
};
const PAST: Record<string, string> = { approve: 'Approved', reject: 'Rejected', accept: 'Accepted', decline: 'Declined', confirm: 'Confirmed', pay: 'Payment recorded' };
const EVERYTHING = ['/api/mobile', '/api/leaves', '/api/expenses', '/api/tasks', '/api/project-payments', '/api/invoices', '/api/notifications', '/api/dashboard'];

export function InboxScreen() {
  const { tab } = useLocalSearchParams<{ tab?: string }>();
  const [on, setOn] = useState(tab === 'news' ? 'news' : 'approvals');
  useEffect(() => { if (tab) setOn(tab === 'news' ? 'news' : 'approvals'); }, [tab]);
  const home = useGet('/api/mobile/home');
  const d = home.data?.data;
  const switcher = <View style={{ paddingHorizontal: space.gutter, paddingBottom: 8 }}><Segmented value={on} onChange={setOn} options={[{ value: 'approvals', label: d?.approvals ? `To decide  ${d.approvals}` : 'To decide' }, { value: 'news', label: d?.unread ? `News  ${d.unread}` : 'News' }]} /></View>;
  return on === 'news' ? <News over={switcher} title="Inbox" /> : <Approvals over={switcher} />;
}

function Approvals({ over }: { over: React.ReactNode }) {
  const query = useGet('/api/mobile/approvals');
  const { say } = useOverlay();
  const [open, setOpen] = useState<Rec | null>(null);
  const [asking, setAsking] = useState<{ item: Rec; action: Rec } | null>(null);
  const [paying, setPaying] = useState<Rec | null>(null);
  const [gone, setGone] = useState<string[]>([]);
  const [code, setCode] = useState<string | null>(null);
  const items = useMemo<Rec[]>(() => (query.data?.data ?? []).filter((i: Rec) => !gone.includes(i.kind + i.id)), [query.data, gone]);
  // The count above the list moves with the row; the reload after it has the last word.
  const count = (by: number) => queryClient.setQueryData(['/api/mobile/home'], (h: any) => (h?.data ? { ...h, data: { ...h.data, approvals: Math.max(0, h.data.approvals + by) } } : h));
  const finished = (item: Rec, what: string) => { setGone((g) => [...g, item.kind + item.id]); count(-1); say(what); refreshAll(...EVERYTHING); };

  async function decide(item: Rec, action: Rec, note?: string) {
    if (action.form) { setOpen(null); setPaying(item); return; }
    if (action.note && note === undefined) { setOpen(null); setAsking({ item, action }); return; }
    const id = item.kind + item.id;
    setOpen(null); setAsking(null);
    setGone((g) => [...g, id]); count(-1);
    try {
      const res = await api.request(action.method, action.path, { ...action.body, ...(action.note && note ? { [action.note]: note } : {}) });
      if (action.reveals) setCode(String((res.data ?? res)[action.reveals] ?? ''));
      say(PAST[action.key] ?? 'Done');
    } catch (e) {
      // Someone else was faster: the list reloads. Anything else puts the item back.
      if (!(e instanceof ApiError && e.status === 409)) setGone((g) => g.filter((x) => x !== id));
      say((e as Error).message, { bad: true });
    }
    refreshAll(...EVERYTHING);
  }
  return (
    <>
      <ListScreen title="Inbox" back={false} header={over} items={items} keyOf={(i) => i.kind + i.id} query={query}
        empty={<Empty icon={CheckCheck} title="All decided" text="Leave, payments and tasks that need you show up here" />}
        render={(i, n) => {
          const [yes, no] = i.actions as Rec[];
          return (
            <Rise i={n}>
              <Swipe right={{ label: yes!.label, icon: Check, tone: 'green', stays: !!yes!.form, run: () => decide(i, yes!) }} left={no ? { label: no.label, icon: X, tone: 'red', stays: !!no.note, run: () => decide(i, no) } : null}>
                <Item i={i} onPress={() => setOpen(i)} />
              </Swipe>
            </Rise>
          );
        }} />
      <Details item={open} onClose={() => setOpen(null)} decide={decide} />
      <Reason key={asking?.item.id} asking={asking} onClose={() => setAsking(null)} send={(note) => asking && decide(asking.item, asking.action, note)} />
      <MoneyForm item={paying} onClose={() => setPaying(null)} onDone={(what) => { const i = paying; setPaying(null); if (i) finished(i, what); }} />
      <Sheet open={!!code} onClose={() => setCode(null)} title="Give them this code"><T v="display" num center style={{ letterSpacing: 6, paddingVertical: 20 }}>{code}</T></Sheet>
    </>
  );
}

function Item({ i, onPress }: { i: Rec; onPress: () => void }) {
  const c = useColors();
  const k = KIND[i.kind] ?? { icon: Bell, label: '' };
  return (
    <Press fill onPress={onPress} accessibilityHint="Opens the details. Swipe right to accept, left to refuse" style={{ flexDirection: 'row', gap: 14, paddingHorizontal: space.gutter, paddingVertical: 14, alignItems: 'center' }}>
      {i.who ? <Avatar name={i.who.name} uri={i.who.avatar} size={42} /> : <View style={{ width: 42, height: 42, borderRadius: 21, backgroundColor: c.subtle, alignItems: 'center', justifyContent: 'center' }}><k.icon size={19} color={c.text} strokeWidth={1.9} /></View>}
      <View style={{ flex: 1, gap: 2 }}>
        <T v="strong" style={{ fontWeight: '500' }} numberOfLines={2}>{i.title}</T>
        <T v="small" tone="muted" numberOfLines={1}>{i.who?.name ?? i.detail ?? k.label}</T>
      </View>
      <View style={{ alignItems: 'flex-end', gap: 2 }}>
        {i.amount != null && <T v="label" num>{money(i.amount, i.currency)}</T>}
        <T v="small" tone="muted">{ago(i.at)}</T>
      </View>
    </Press>
  );
}

function Details({ item, onClose, decide }: { item: Rec | null; onClose: () => void; decide: (i: Rec, a: Rec) => void }) {
  const router = useRouter();
  const [last, setLast] = useState<Rec | null>(null);
  useEffect(() => { if (item) setLast(item); }, [item]);
  const i = item ?? last;
  if (!i) return null;
  const [yes, no] = i.actions as Rec[];
  const go = (to: string) => { onClose(); setTimeout(() => router.push(to as any), 180); };
  return (
    <Sheet open={!!item} onClose={onClose} title={i.title} footer={<>{no && <Button label={no.label} kind="danger" grow onPress={() => decide(i, no)} />}<Button label={yes!.label} grow onPress={() => decide(i, yes!)} /></>}>
      <View style={{ gap: 14 }}>
        {i.kind === 'LEAVE' && !!i.detail && <T style={{ paddingHorizontal: space.gutter }}>{i.detail}</T>}
        <Facts items={[
          ['Kind', KIND[i.kind]?.label], ['From', i.who?.name], ['Amount', i.amount != null ? money(i.amount, i.currency) : null], ['Dates', i.from ? (date(i.from) === date(i.to) ? date(i.from) : `${date(i.from)} to ${date(i.to)}`) : null],
          ['Due', i.due ? relDay(i.due) : null], ['Paid on', date(i.paymentDate)], ['Details', i.kind !== 'LEAVE' ? i.detail : null], ['Asked', ago(i.at) === 'now' ? 'Just now' : date(i.at)],
        ]} />
        <View style={{ flexDirection: 'row', gap: 10, paddingHorizontal: space.gutter }}>
          {i.attachment && <Button size="sm" kind="secondary" icon={Paperclip} label="Receipt" onPress={() => (/^https?:/.test(i.attachment) ? Linking.openURL(i.attachment) : go(webRoute(i.attachment, 'Receipt')))} />}
          {i.link && <Button size="sm" kind="secondary" label="Open" onPress={() => { const to = resolveLink(i.link); if (to) go(to); }} />}
        </View>
      </View>
    </Sheet>
  );
}

function Reason({ asking, onClose, send }: { asking: { item: Rec; action: Rec } | null; onClose: () => void; send: (note: string) => void }) {
  const [note, setNote] = useState('');
  return (
    <Sheet open={!!asking} onClose={onClose} title="Say why" footer={<Button label={asking?.action.label ?? 'Reject'} kind="danger" grow disabled={!note.trim()} onPress={() => send(note.trim())} />}>
      <View style={{ paddingHorizontal: space.gutter }}><Field value={note} onChangeText={setNote} multiline autoFocus accessibilityLabel="Reason" placeholder="They will see this" /></View>
    </Sheet>
  );
}

const NEWS_ICON: Record<string, any> = {
  TASK: ClipboardList, PROJECT: Briefcase, MESSAGE: MessageSquare, COMMENT: MessageSquare, LEAD: TrendingUp, PAYMENT: Banknote, EXPENSE: Receipt, INVOICE: Receipt, SALARY: Banknote, LEAVE: Clock, ASSET: PackageCheck, MAIL: Mail, NEW_MAIL: Mail,
  CALENDAR: CalendarDays, BRIEF: CalendarDays, ANNOUNCEMENT: Megaphone,
};
export function News({ over, title = 'News', back = false }: { over?: React.ReactNode; title?: string; back?: boolean }) {
  const c = useColors();
  const router = useRouter();
  const { say } = useOverlay();
  const query = usePages('/api/notifications');
  const rows = useMemo<Rec[]>(() => (query.data?.pages ?? []).flatMap((p: Rec) => p.data), [query.data]);
  const unread = (query.data?.pages?.[0] as Rec | undefined)?.unreadCount ?? 0;
  const change = (fn: (r: Rec) => Rec | null) => queryClient.setQueriesData({ predicate: (q) => String(q.queryKey[0]).startsWith('/api/notifications') && q.queryKey[1] === 'pages' }, (old: any) => old && { ...old, pages: old.pages.map((p: Rec) => ({ ...p, data: p.data.map(fn).filter(Boolean) })) });
  const after = () => refreshAll('/api/notifications', '/api/mobile/home');
  function open(n: Rec) {
    if (!n.isRead) { change((r) => (r.id === n.id ? { ...r, isRead: true } : r)); api.patch(`/api/notifications/${n.id}`).then(after).catch(() => {}); }
    const to = resolveLink(n.link);
    if (to) router.push(to as any);
  }
  async function readAll() { change((r) => ({ ...r, isRead: true })); try { await api.patch('/api/notifications'); } catch (e) { say((e as Error).message, { bad: true }); } after(); }
  async function remove(n: Rec) { change((r) => (r.id === n.id ? null : r)); try { await api.del(`/api/notifications/${n.id}`); } catch (e) { say((e as Error).message, { bad: true }); } after(); }
  return (
    <ListScreen title={title} back={back} header={over} items={rows} keyOf={(n) => n.id} query={query}
      right={unread > 0 ? <IconButton icon={CheckCheck} label="Mark all as read" onPress={readAll} /> : undefined}
      empty={<Empty icon={BellOff} title="Nothing new" />} divider={false}
      render={(n, i) => {
        const Icon = NEWS_ICON[n.type] ?? Bell;
        return (
          <Animated.View layout={LinearTransition.duration(200)}>
            <Rise i={i}>
              <Swipe left={{ label: 'Delete', icon: Trash2, tone: 'red', run: () => remove(n) }}>
                <Press fill onPress={() => open(n)} accessibilityLabel={`${n.isRead ? '' : 'Unread, '}${n.title}. ${n.message}`} style={{ flexDirection: 'row', gap: 14, paddingHorizontal: space.gutter, paddingVertical: 13 }}>
                  <Icon size={20} color={n.isRead ? c.faint : c.tone.blue.solid} strokeWidth={1.9} style={{ marginTop: 1 }} />
                  <View style={{ flex: 1, gap: 2 }}>
                    <T v="label" tone={n.isRead ? 'muted' : 'text'} style={{ fontWeight: n.isRead ? '500' : '600' }}>{n.title}</T>
                    <T v="small" tone="muted" numberOfLines={3}>{n.message}</T>
                  </View>
                  <T v="small" tone="muted">{ago(n.createdAt)}</T>
                </Press>
              </Swipe>
              <Divider inset={54} />
            </Rise>
          </Animated.View>
        );
      }} />
  );
}

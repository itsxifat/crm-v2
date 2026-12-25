import { useMemo, useState } from 'react';
import { ScrollView, View, useWindowDimensions } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import Animated, { FadeIn, SlideInLeft, SlideInRight } from 'react-native-reanimated';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import { scheduleOnRN } from 'react-native-worklets';
import { CalendarRange, ChevronLeft, ChevronRight, ListTodo, MapPin, Pin, Plus, Repeat, StickyNote, Trash2 } from 'lucide-react-native';
import { space, useColors, useReducedMotion } from '@/theme';
import { api, type Rec } from '@/lib/api';
import { refreshAll, useGet, usePages } from '@/lib/query';
import { useSession } from '@/lib/session';
import { confirm, tick } from '@/lib/haptics';
import { ago, dayKey, dayStartISO, daysFromToday, longDay, monthName, relDay, shiftDay, time } from '@/lib/format';
import { Avatar, Button, CheckCircle, Divider, Empty, Fab, Facts, IconButton, LoadError, Press, Rise, RowBones, Screen, Segmented, Sheet, Swipe, T, useOverlay } from '@/ui';

const TABS = [{ value: 'agenda', label: 'Calendar' }, { value: 'todos', label: 'To-dos' }, { value: 'notes', label: 'Notes' }];
const FORM: Record<string, string> = { agenda: 'event', todos: 'todo', notes: 'note' };

export default function Organizer() {
  const c = useColors();
  const router = useRouter();
  const { can } = useSession();
  const { tab } = useLocalSearchParams<{ tab?: string }>();
  const [on, setOn] = useState(TABS.some((t) => t.value === tab) ? tab! : 'agenda');
  const [day, setDay] = useState(dayKey());
  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <Screen title="Organizer" pad={110} onRefresh={() => refreshAll('/api/organizer')}>
        <View style={{ paddingHorizontal: space.gutter, marginBottom: 12 }}><Segmented options={TABS} value={on} onChange={setOn} /></View>
        {on === 'agenda' ? <Agenda day={day} setDay={setDay} /> : on === 'todos' ? <Todos /> : <Notes />}
      </Screen>
      {can('organizer.manage') && <Fab icon={Plus} label={`Add ${on === 'agenda' ? 'an event' : on === 'todos' ? 'a to-do' : 'a note'}`} bottom={34} onPress={() => router.push(`/form/${FORM[on]}${on === 'agenda' ? `?day=${day}` : ''}` as any)} />}
    </View>
  );
}

const monthStart = (k: string) => `${k.slice(0, 7)}-01`;
const shiftMonth = (k: string, n: number) => { const d = new Date(`${monthStart(k)}T00:00:00Z`); d.setUTCMonth(d.getUTCMonth() + n); return d.toISOString().slice(0, 10); };
/** Six weeks from the Sunday on or before the first: how the CRM's calendar reads. */
const grid = (k: string) => { const s = monthStart(k), back = new Date(`${s}T00:00:00Z`).getUTCDay(); return Array.from({ length: 42 }, (_, i) => shiftDay(s, i - back)); };

function Agenda({ day, setDay }: { day: string; setDay: (k: string) => void }) {
  const c = useColors();
  const { width } = useWindowDimensions();
  const reduced = useReducedMotion();
  const [month, setMonth] = useState(monthStart(day));
  const [dir, setDir] = useState(0);
  const [open, setOpen] = useState<Rec | null>(null);
  const cells = useMemo(() => { const g = grid(month); return g.slice(35)[0]!.slice(0, 7) === month.slice(0, 7) ? g : g.slice(0, 35); }, [month]);
  const q = useGet(`/api/organizer/events?from=${dayStartISO(cells[0]!)}&to=${dayStartISO(shiftDay(cells[cells.length - 1]!, 1))}`, { placeholderData: (old: any) => old });
  const byDay = useMemo(() => {
    const out: Record<string, Rec[]> = {};
    for (const e of (q.data?.data ?? []) as Rec[]) {
      // All-day ends on the start of its last day; one that ends at midnight is not on the next day.
      const last = dayKey(+new Date(e.end) - (e.allDay ? 0 : 1));
      let k = dayKey(e.start);
      for (let n = 0; n < 42; n++) { (out[k] ??= []).push(e); if (k >= last) break; k = shiftDay(k, 1); }
    }
    return out;
  }, [q.data]);
  const flip = (n: number) => { tick(); setDir(n); const m = shiftMonth(month, n); setMonth(m); setDay(m.slice(0, 7) === dayKey().slice(0, 7) ? dayKey() : m); };
  const pan = usePanGesture({ activeOffsetX: [-20, 20], failOffsetY: [-14, 14], onDeactivate: (e) => { if (Math.abs(e.translationX) > width * 0.18 || Math.abs(e.velocityX) > 700) scheduleOnRN(flip, e.translationX < 0 ? 1 : -1); } });
  const list = [...(byDay[day] ?? [])].sort((a, b) => Number(b.allDay) - Number(a.allDay) || +new Date(a.start) - +new Date(b.start));
  const cell = (width - 32) / 7;
  return (
    <>
      <View style={{ flexDirection: 'row', alignItems: 'center', paddingLeft: space.gutter, paddingRight: 8 }}>
        <T v="heading" style={{ flex: 1 }}>{monthName(month)}</T>
        {month.slice(0, 7) !== dayKey().slice(0, 7) && <Button size="sm" kind="ghost" label="Today" onPress={() => { setDir(0); setMonth(monthStart(dayKey())); setDay(dayKey()); }} />}
        <IconButton icon={ChevronLeft} label="Previous month" onPress={() => flip(-1)} /><IconButton icon={ChevronRight} label="Next month" onPress={() => flip(1)} />
      </View>
      <View style={{ flexDirection: 'row', paddingHorizontal: 16 }}>{['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((d, i) => <T key={i} v="small" tone="muted" center style={{ width: cell }}>{d}</T>)}</View>
      <GestureDetector gesture={pan}>
        <View style={{ overflow: 'hidden' }} collapsable={false}>
          <Animated.View key={month} entering={reduced || !dir ? FadeIn.duration(160) : (dir > 0 ? SlideInRight : SlideInLeft).duration(240)} style={{ flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: 16 }}>
            {cells.map((k) => {
              const picked = k === day, today = k === dayKey(), out = k.slice(0, 7) !== month.slice(0, 7), n = byDay[k]?.length ?? 0;
              return (
                <Press key={k} scale={0.88} onPress={() => { tick(); setDay(k); }} accessibilityLabel={`${longDay(dayStartISO(k))}${n ? `, ${n} events` : ''}`} accessibilityState={{ selected: picked }} style={{ width: cell, height: 48, alignItems: 'center', justifyContent: 'center' }}>
                  <View style={{ width: 38, height: 38, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: picked ? c.primary : 'transparent' }}>
                    <T v="label" num maxFontSizeMultiplier={1.15} color={picked ? c.onPrimary : today ? c.brand : out ? c.faint : c.text} style={{ fontWeight: today || picked ? '700' : '500' }}>{Number(k.slice(8))}</T>
                    <View style={{ flexDirection: 'row', gap: 3, height: 4 }}>{Array.from({ length: Math.min(3, n) }, (_, i) => <View key={i} style={{ width: 4, height: 4, borderRadius: 2, backgroundColor: picked ? c.onPrimary : c.tone.blue.solid }} />)}</View>
                  </View>
                </Press>
              );
            })}
          </Animated.View>
        </View>
      </GestureDetector>
      <T v="heading" style={{ paddingHorizontal: space.gutter, marginTop: 18, marginBottom: 6 }}>{Math.abs(daysFromToday(dayStartISO(day))) <= 1 ? relDay(dayStartISO(day)) : longDay(dayStartISO(day))}</T>
      {q.isLoading ? <RowBones n={3} lead={false} /> : q.isError && !q.data ? <LoadError error={q.error} retry={q.refetch} /> : !list.length ? <Empty icon={CalendarRange} title="Nothing on this day" /> : list.map((e, i) => <Rise key={day + e.key} i={i}><EventRow e={e} onPress={() => setOpen(e)} /></Rise>)}
      <EventSheet e={open} onClose={() => setOpen(null)} />
    </>
  );
}
const HUE: Record<string, 'blue' | 'green' | 'amber' | 'red' | 'violet' | 'orange' | 'neutral'> = { blue: 'blue', sky: 'blue', indigo: 'violet', violet: 'violet', purple: 'violet', pink: 'red', rose: 'red', red: 'red', orange: 'orange', amber: 'amber', yellow: 'amber', green: 'green', emerald: 'green', teal: 'green', zinc: 'neutral' };
function EventRow({ e, onPress }: { e: Rec; onPress: () => void }) {
  const c = useColors();
  const t = c.tone[HUE[e.color] ?? 'blue'];
  return (
    <Press onPress={onPress} style={{ marginHorizontal: space.gutter, marginBottom: 8, borderRadius: 16, backgroundColor: t.bg, padding: 14, flexDirection: 'row', gap: 14 }}>
      <View style={{ width: 66 }}><T v="label" num color={t.fg}>{e.allDay ? 'All day' : time(e.start)}</T>{!e.allDay && <T v="small" num color={t.fg}>{time(e.end)}</T>}</View>
      <View style={{ flex: 1, gap: 2 }}><T v="strong" color={t.fg}>{e.title}</T><T v="small" color={t.fg}>{[e.location, e.organizer?.name].filter(Boolean).join(', ')}</T></View>
    </Press>
  );
}
function EventSheet({ e, onClose }: { e: Rec | null; onClose: () => void }) {
  const { can } = useSession();
  const { ask, say } = useOverlay();
  const [last, setLast] = useState<Rec | null>(null);
  if (e && e !== last) setLast(e);
  const x = e ?? last;
  if (!x) return null;
  async function remove() {
    onClose();
    if (!(await ask({ title: x!.isRecurring ? 'Delete every occurrence?' : 'Delete this event?', yes: 'Delete', danger: true }))) return;
    try { await api.del(`/api/organizer/events/${x!.id}`); say('Event deleted'); refreshAll('/api/organizer', '/api/mobile/home'); } catch (err) { say((err as Error).message, { bad: true }); }
  }
  return (
    <Sheet open={!!e} onClose={onClose} title={x.title} footer={can('organizer.manage') ? <Button label="Delete" icon={Trash2} kind="danger" grow onPress={remove} /> : undefined}>
      <Facts items={[['When', x.allDay ? (dayKey(x.end) > dayKey(x.start) ? `${longDay(x.start)} to ${longDay(x.end)}` : longDay(x.start)) : `${relDay(x.start)}, ${time(x.start)} to ${time(x.end)}`], ['Place', x.location ? <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center', flexShrink: 1 }}><MapPin size={14} color="#888" /><T v="label" style={{ flexShrink: 1 }}>{x.location}</T></View> : null], ['Repeats', x.isRecurring ? <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center' }}><Repeat size={14} color="#888" /><T v="label">{x.repeat[0] + x.repeat.slice(1).toLowerCase()}</T></View> : null], ['Organizer', x.organizer?.name], ['Calendar', x.calendar?.name], ['Notes', x.description]]} />
    </Sheet>
  );
}

function Todos() {
  const { can } = useSession();
  const { say } = useOverlay();
  const [show, setShow] = useState<'open' | 'done'>('open');
  const q = usePages('/api/organizer/todos', { status: show === 'done' ? 'DONE' : undefined });
  const [flip, setFlip] = useState<Record<string, string>>({});
  const rows = ((q.data?.pages ?? []).flatMap((p: Rec) => p.data) as Rec[]).map((t): Rec => ({ ...t, status: flip[t.id] ?? t.status })).filter((t) => (show === 'done' ? true : t.status !== 'DONE' || flip[t.id]));
  const edit = can('organizer.manage');
  async function set(t: Rec) {
    const to = t.status === 'DONE' ? 'OPEN' : 'DONE';
    setFlip((f) => ({ ...f, [t.id]: to })); if (to === 'DONE') confirm();
    try { await api.patch(`/api/organizer/todos/${t.id}`, { status: to }); setTimeout(async () => { await refreshAll('/api/organizer/todos', '/api/mobile/home'); setFlip((f) => { const { [t.id]: _, ...rest } = f; return rest; }); }, 600); } catch (e) { setFlip((f) => ({ ...f, [t.id]: t.status })); say((e as Error).message, { bad: true }); }
  }
  async function remove(t: Rec) { try { await api.del(`/api/organizer/todos/${t.id}`); say('To-do deleted'); } catch (e) { say((e as Error).message, { bad: true }); } refreshAll('/api/organizer', '/api/mobile/home'); }
  return (
    <>
      <View style={{ flexDirection: 'row', justifyContent: 'flex-end', paddingHorizontal: 12 }}><Button size="sm" kind="ghost" label={show === 'open' ? 'Show finished' : 'Show open'} onPress={() => setShow(show === 'open' ? 'done' : 'open')} /></View>
      {q.isLoading ? <RowBones n={5} /> : q.isError ? <LoadError error={q.error} retry={q.refetch} /> : !rows.length ? <Empty icon={ListTodo} title={show === 'open' ? 'All done' : 'Nothing finished yet'} /> : rows.map((t, i) => {
        const done = t.status === 'DONE', late = !done && t.dueDate && t.dueDate < dayKey();
        return (
          <Rise key={t.id} i={i}>
            <Swipe left={edit ? { label: 'Delete', icon: Trash2, tone: 'red', run: () => remove(t) } : null}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: space.gutter, minHeight: 62, paddingVertical: 10 }}>
                <CheckCircle done={done} label={t.title} onPress={edit ? () => set(t) : undefined} />
                <View style={{ flex: 1, gap: 2 }}><T v="strong" tone={done ? 'muted' : 'text'} style={[{ fontWeight: '500' }, done && { textDecorationLine: 'line-through' }]}>{t.title}</T><T v="small" tone="muted" numberOfLines={1}>{[t.organizer?.name, t.list?.name !== 'To-do' && t.list?.name].filter(Boolean).join(', ')}</T></View>
                {t.dueDate && <T v="label" tone={late ? 'danger' : 'muted'}>{relDay(dayStartISO(t.dueDate))}</T>}
                {t.assignee && <Avatar name={t.assignee.name} uri={t.assignee.avatar} size={28} />}
              </View>
            </Swipe><Divider inset={60} />
          </Rise>);
      })}
      {q.hasNextPage && <Button kind="ghost" label="Show more" busy={q.isFetchingNextPage} onPress={() => q.fetchNextPage()} />}
    </>
  );
}
function Notes() {
  const c = useColors();
  const router = useRouter();
  const { can } = useSession();
  const { ask, say } = useOverlay();
  const q = usePages('/api/organizer/notes');
  const [open, setOpen] = useState<Rec | null>(null), [last, setLast] = useState<Rec | null>(null);
  if (open && open !== last) setLast(open);
  const x = open ?? last;
  const rows = (q.data?.pages ?? []).flatMap((p: Rec) => p.data) as Rec[];
  async function remove() { const id = x!.id; setOpen(null); if (!(await ask({ title: 'Delete this note?', yes: 'Delete', danger: true }))) return; try { await api.del(`/api/organizer/notes/${id}`); say('Note deleted'); refreshAll('/api/organizer'); } catch (e) { say((e as Error).message, { bad: true }); } }
  if (q.isLoading) return <RowBones n={4} lead={false} />;
  if (q.isError) return <LoadError error={q.error} retry={q.refetch} />;
  if (!rows.length) return <Empty icon={StickyNote} title="No notes yet" />;
  // Two uneven columns: short notes sit beside long ones.
  const cols = [rows.filter((_, i) => i % 2 === 0), rows.filter((_, i) => i % 2 === 1)];
  return (
    <>
      <View style={{ flexDirection: 'row', gap: 10, paddingHorizontal: space.gutter }}>
        {cols.map((col, n) => <View key={n} style={{ flex: 1, gap: 10 }}>{col.map((x, i) => (
          <Rise key={x.id} i={i * 2 + n}><Press onPress={() => setOpen(x)} style={{ borderRadius: 18, padding: 15, gap: 6, backgroundColor: x.color && x.color !== 'zinc' ? c.tone[HUE[x.color] ?? 'neutral'].bg : c.subtle }}>
            {x.pinned && <Pin size={14} color={c.muted} />}{!!x.title && <T v="strong" numberOfLines={2}>{x.title}</T>}<T v="small" numberOfLines={8}>{x.content}</T><T v="small" tone="muted">{x.organizer?.name}</T>
          </Press></Rise>))}</View>)}
      </View>
      {x && <Sheet open={!!open} onClose={() => setOpen(null)} title={x.title || 'Note'} footer={can('organizer.manage') ? <><Button label="Delete" kind="danger" grow onPress={remove} /><Button label="Edit" grow onPress={() => { setOpen(null); setTimeout(() => router.push(`/form/note?id=${x.id}` as any), 180); }} /></> : undefined}>
        <ScrollView contentContainerStyle={{ paddingHorizontal: space.gutter, gap: 12 }}><T selectable>{x.content}</T><T v="small" tone="muted">{[x.organizer?.name, x.updatedBy?.name, ago(x.updatedAt)].filter(Boolean).join(', ')}</T></ScrollView>
      </Sheet>}
    </>
  );
}

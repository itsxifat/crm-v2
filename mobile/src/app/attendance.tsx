import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { CalendarCheck, ChevronLeft, ChevronRight, Users } from 'lucide-react-native';
import { space, useColors } from '@/theme';
import { api, type Rec } from '@/lib/api';
import { refreshAll, useGet } from '@/lib/query';
import { useSession } from '@/lib/session';
import { labelOf, toneOf } from '@/lib/status';
import { date, dayKey, dayStartISO, longDay, monthName, shiftDay, time, weekday } from '@/lib/format';
import { Avatar, Badge, Chips, Divider, Empty, IconButton, LoadError, Rise, Row, RowBones, Screen, Segmented, T, useOverlay } from '@/ui';

const STATES = ['PRESENT', 'LATE', 'HALF_DAY', 'ABSENT', 'ON_LEAVE'];
const keyOf = (r: Rec) => r.day ?? dayKey(r.date);
const empOf = (r: Rec) => String(r.employeeId?._id ?? r.employeeId?.id ?? r.employeeId);
const hours = (r: Rec) => (r.checkIn ? `${time(r.checkIn)}${r.checkOut ? ` to ${time(r.checkOut)}` : ''}` : null);

export default function Attendance() {
  const { can } = useSession();
  const manages = can('hr.attendance.manage');
  const [on, setOn] = useState(manages ? 'day' : 'month');
  const [day, setDay] = useState(dayKey());
  const c = useColors();
  const step = (n: number) => { if (on === 'day') setDay(shiftDay(day, n)); else { const d = new Date(`${day.slice(0, 7)}-01T00:00:00Z`); d.setUTCMonth(d.getUTCMonth() + n); setDay(d.toISOString().slice(0, 10)); } };
  const last = on === 'day' ? day >= dayKey() : day.slice(0, 7) >= dayKey().slice(0, 7);
  return (
    <Screen title="Attendance" onRefresh={() => refreshAll('/api/attendance', '/api/employees')}>
      {manages && <View style={{ paddingHorizontal: space.gutter, marginBottom: 10 }}><Segmented options={[{ value: 'day', label: 'Mark a day' }, { value: 'month', label: 'Month' }]} value={on} onChange={setOn} /></View>}
      <View style={{ flexDirection: 'row', alignItems: 'center', paddingLeft: space.gutter, paddingRight: 8, marginBottom: 6 }}>
        <T v="heading" style={{ flex: 1 }}>{on === 'day' ? longDay(dayStartISO(day)) : monthName(day)}</T>
        <IconButton icon={ChevronLeft} label="Earlier" onPress={() => step(-1)} /><IconButton icon={ChevronRight} label="Later" tone={last ? c.faint : undefined} onPress={last ? undefined : () => step(1)} />
      </View>
      {on === 'day' ? <Day day={day} /> : <Month month={day.slice(0, 7)} all={manages} />}
    </Screen>
  );
}

function Day({ day }: { day: string }) {
  const { say } = useOverlay();
  const people = useGet('/api/employees?status=active&limit=200');
  const q = useGet(`/api/attendance?month=${day.slice(0, 7)}`);
  const [saved, setSaved] = useState<Record<string, string>>({});
  const marks = useMemo(() => new Map<string, Rec>(((q.data?.data ?? []) as Rec[]).filter((r) => keyOf(r) === day).map((r) => [empOf(r), r])), [q.data, day]);
  if (people.isLoading || q.isLoading) return <RowBones n={7} />;
  if (people.isError || q.isError) return <LoadError error={people.error ?? q.error} retry={() => { people.refetch(); q.refetch(); }} />;
  const rows = (people.data.data as Rec[]).filter((e) => !e.resigned);
  if (!rows.length) return <Empty icon={Users} title="No one to mark" />;
  const stateOf = (e: Rec) => saved[`${day}:${e.id}`] ?? marks.get(e.id)?.status ?? null;
  async function mark(e: Rec, status: string) {
    const k = `${day}:${e.id}`, old = marks.get(e.id);
    setSaved((s) => ({ ...s, [k]: status }));
    // Times already recorded stay as they are.
    try { await api.post('/api/attendance', { employeeId: e.id, date: dayStartISO(day), status, checkIn: old?.checkIn ?? null, checkOut: old?.checkOut ?? null, notes: old?.notes ?? null }); refreshAll('/api/attendance', '/api/mobile/home'); } catch (x) { setSaved(({ [k]: _, ...s }) => s); say((x as Error).message, { bad: true }); }
  }
  const done = rows.filter(stateOf).length;
  return (
    <>
      <T v="small" tone="muted" style={{ paddingHorizontal: space.gutter, marginBottom: 6 }}>{done} of {rows.length} marked</T>
      {rows.map((e, i) => { const s = stateOf(e); return (
        <Rise key={e.id} i={i}>
          <View style={{ paddingVertical: 10, gap: 10 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: space.gutter }}><Avatar name={e.userId?.name} uri={e.photo ?? e.userId?.avatar} size={36} /><T v="strong" style={{ flex: 1, fontWeight: '500' }} numberOfLines={1}>{e.userId?.name}</T>{!!hours(marks.get(e.id) ?? {}) && <T v="small" tone="muted">{hours(marks.get(e.id)!)}</T>}</View>
            <Chips options={STATES.map((v) => ({ value: v, label: labelOf(v) }))} value={s} onChange={(v) => { if (v) mark(e, v); }} />
          </View><Divider />
        </Rise>); })}
    </>
  );
}

function Month({ month, all }: { month: string; all: boolean }) {
  const c = useColors();
  const q = useGet(`/api/attendance?month=${month}`);
  if (q.isLoading) return <RowBones n={6} />;
  if (q.isError) return <LoadError error={q.error} retry={q.refetch} />;
  const rows = q.data.data as Rec[];
  if (!rows.length) return <Empty icon={CalendarCheck} title="Nothing recorded this month" />;
  const total = (list: Rec[]) => STATES.map((s) => [s, list.filter((r) => r.status === s).length] as const).filter(([, n]) => n);
  if (!all) return (
    <>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingHorizontal: space.gutter, marginBottom: 10 }}>{total(rows).map(([s, n]) => <Badge key={s} label={`${n} ${labelOf(s).toLowerCase()}`} tone={toneOf(s)} />)}</View>
      {rows.map((r, i) => <Rise key={r._id} i={i}><Row title={`${weekday(r.date)}, ${date(r.date)}`} sub={hours(r)} badge={r.status} /><Divider /></Rise>)}
    </>
  );
  const people = [...rows.reduce<Map<string, Rec[]>>((m, r) => { const k = empOf(r); if (!m.has(k)) m.set(k, []); m.get(k)!.push(r); return m; }, new Map()).entries()];
  return <>{people.map(([k, list], i) => { const p = list[0]!.employeeId, sums = total(list); return (
    <Rise key={k} i={i}><View accessible accessibilityLabel={`${p?.userId?.name}: ${sums.map(([s, n]) => `${n} ${labelOf(s)}`).join(', ')}`} style={{ flexDirection: 'row', gap: 14, alignItems: 'center', paddingHorizontal: space.gutter, paddingVertical: 12 }}>
      <Avatar name={p?.userId?.name} uri={p?.photo ?? p?.userId?.avatar} />
      <View style={{ flex: 1, gap: 8 }}><T v="strong" style={{ fontWeight: '500' }}>{p?.userId?.name}</T>
        <View style={{ flexDirection: 'row', gap: 2, height: 8, borderRadius: 4, overflow: 'hidden' }}>{sums.map(([s, n]) => <View key={s} style={{ flex: n, backgroundColor: c.tone[toneOf(s)].solid }} />)}</View>
        <T v="small" tone="muted">{sums.map(([s, n]) => `${n} ${labelOf(s).toLowerCase()}`).join(', ')}</T></View>
    </View><Divider inset={74} /></Rise>); })}</>;
}

/** Inputs. Labels sit above, errors below, and every control is at least 48 tall. */
import { useEffect, useMemo, useState, type ComponentRef, type ReactNode, type Ref } from 'react';
import { ScrollView, TextInput, View, type TextInputProps } from 'react-native';
import { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import Animated, { useAnimatedStyle, useSharedValue, withTiming, interpolateColor, FadeIn, LinearTransition } from 'react-native-reanimated';
import { CalendarDays, Check, ChevronDown, Clock, Eye, EyeOff, Search, X } from 'lucide-react-native';
import { radius, space, useColors } from '@/theme';
import { tick } from '@/lib/haptics';
import { date as fmtDate, dayKey, dayStartISO, time as fmtTime } from '@/lib/format';
import { useGet } from '@/lib/query';
import { Avatar, IconButton, RowBones } from './basics';
import { Sheet } from './overlay';
import { Press } from './press';
import { T } from './text';

export type InputRef = Ref<ComponentRef<typeof TextInput>>;

export function Labeled({ label, error, hint, optional, children }: { label?: string; error?: string | null; hint?: string; optional?: boolean; children: ReactNode }) {
  return (
    <View style={{ gap: 7 }}>
      {label && <T v="label">{label}{optional && <T v="label" tone="muted" style={{ fontWeight: '400' }}> (optional)</T>}</T>}
      {children}
      {error ? <Animated.View entering={FadeIn.duration(160)}><T v="small" tone="danger" accessibilityLiveRegion="polite">{error}</T></Animated.View> : hint ? <T v="small" tone="muted">{hint}</T> : null}
    </View>
  );
}

export type FieldProps = TextInputProps & { label?: string; error?: string | null; hint?: string; optional?: boolean; prefix?: string; secret?: boolean; ref?: InputRef; right?: ReactNode };
export function Field({ label, error, hint, optional, prefix, secret, multiline, right, style, ref, onFocus, onBlur, ...rest }: FieldProps) {
  const c = useColors();
  const focus = useSharedValue(0);
  const [shown, setShown] = useState(false);
  const box = useAnimatedStyle(() => ({ borderColor: error ? c.danger : interpolateColor(focus.value, [0, 1], [c.line, c.text]) }));
  return (
    <Labeled label={label} error={error} hint={hint} optional={optional}>
      <Animated.View style={[{ borderWidth: 1.5, borderRadius: radius.md, backgroundColor: c.raised, flexDirection: 'row', alignItems: multiline ? 'flex-start' : 'center', minHeight: 52, paddingLeft: 14 }, box]}>
        {prefix && <T tone="muted" style={{ marginRight: 6 }}>{prefix}</T>}
        <TextInput
          ref={ref} accessibilityLabel={label} placeholderTextColor={c.muted} selectionColor={c.tone.blue.solid} cursorColor={c.text}
          secureTextEntry={secret && !shown} multiline={multiline} textAlignVertical={multiline ? 'top' : 'center'} {...rest}
          onFocus={(e) => { focus.value = withTiming(1, { duration: 150 }); onFocus?.(e); }}
          onBlur={(e) => { focus.value = withTiming(0, { duration: 150 }); onBlur?.(e); }}
          style={[{ flex: 1, color: c.text, fontFamily: 'Inter', fontSize: 16, paddingVertical: 13, paddingRight: 14, minHeight: multiline ? 104 : undefined }, style]}
        />
        {secret && <IconButton icon={shown ? EyeOff : Eye} label={shown ? 'Hide' : 'Show'} size={19} tone={c.muted} onPress={() => setShown((v) => !v)} style={{ marginRight: 4 }} />}
        {right}
      </Animated.View>
    </Labeled>
  );
}

export function SearchField({ value, onChange, placeholder = 'Search', autoFocus, ref }: { value: string; onChange: (v: string) => void; placeholder?: string; autoFocus?: boolean; ref?: InputRef }) {
  const c = useColors();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: c.subtle, borderRadius: radius.md, height: 46, paddingLeft: 13, gap: 9 }}>
      <Search size={18} color={c.muted} />
      <TextInput ref={ref} value={value} onChangeText={onChange} placeholder={placeholder} placeholderTextColor={c.muted} autoFocus={autoFocus} accessibilityLabel={placeholder}
        returnKeyType="search" autoCorrect={false} autoCapitalize="none" cursorColor={c.text} style={{ flex: 1, height: 46, fontFamily: 'Inter', fontSize: 16, color: c.text, padding: 0 }} />
      {!!value && <IconButton icon={X} label="Clear" size={17} tone={c.muted} onPress={() => onChange('')} />}
    </View>
  );
}
/** The value once typing pauses. */
export function useSettled<V>(value: V, ms = 280) {
  const [v, set] = useState(value);
  useEffect(() => { const t = setTimeout(() => set(value), ms); return () => clearTimeout(t); }, [value, ms]);
  return v;
}

export type Option = { value: string; label: string; sub?: string | null; avatar?: string | null; count?: number };
export function Chips({ options, value, onChange, inset = space.gutter }: { options: Option[]; value: string | null; onChange: (v: string | null) => void; inset?: number }) {
  const c = useColors();
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 8, paddingHorizontal: inset }}>
      {options.map((o) => {
        const on = o.value === (value ?? '');
        return (
          <Press key={o.value} scale={0.94} onPress={() => { tick(); onChange(on ? null : o.value || null); }} accessibilityState={{ selected: on }} hitSlop={{ top: 6, bottom: 6 }}
            style={{ height: 36, borderRadius: 18, paddingHorizontal: 14, justifyContent: 'center', borderWidth: 1, borderColor: on ? c.primary : c.line, backgroundColor: on ? c.primary : c.bg }}>
            <T v="label" maxFontSizeMultiplier={1.25} tone={on ? 'onPrimary' : 'text'}>{o.label}{o.count !== undefined ? `  ${o.count}` : ''}</T>
          </Press>
        );
      })}
    </ScrollView>
  );
}

/** Two to four views of one thing; the thumb slides between them. */
export function Segmented({ options, value, onChange }: { options: Option[]; value: string; onChange: (v: string) => void }) {
  const c = useColors();
  const [w, setW] = useState(0);
  const i = Math.max(0, options.findIndex((o) => o.value === value));
  const each = w ? (w - 6) / options.length : 0;
  return (
    <View onLayout={(e) => setW(e.nativeEvent.layout.width)} accessibilityRole="tablist" style={{ flexDirection: 'row', backgroundColor: c.subtle, borderRadius: radius.md, padding: 3, height: 44 }}>
      {!!each && <Animated.View layout={LinearTransition.springify().damping(24).stiffness(280)} style={{ position: 'absolute', top: 3, bottom: 3, left: 3 + i * each, width: each, borderRadius: 10, backgroundColor: c.dark ? '#34343B' : '#FFFFFF', elevation: c.dark ? 0 : 1 }} />}
      {options.map((o) => (
        <Press key={o.value} scale={0.96} accessibilityRole="tab" accessibilityState={{ selected: o.value === value }} onPress={() => { if (o.value !== value) { tick(); onChange(o.value); } }}
          style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
          <T v="label" maxFontSizeMultiplier={1.2} numberOfLines={1} tone={o.value === value ? 'text' : 'muted'}>{o.label}</T>
        </Press>
      ))}
    </View>
  );
}

function Trigger({ text, placeholder, icon: Icon = ChevronDown, onPress, onClear, label, error, hint, optional }: { text?: string | null; placeholder: string; icon?: any; onPress: () => void; onClear?: () => void; label?: string; error?: string | null; hint?: string; optional?: boolean }) {
  const c = useColors();
  return (
    <Labeled label={label} error={error} hint={hint} optional={optional}>
      <View style={{ flexDirection: 'row', alignItems: 'center', borderWidth: 1.5, borderColor: error ? c.danger : c.line, borderRadius: radius.md, backgroundColor: c.raised, minHeight: 52 }}>
        <Press fill onPress={onPress} accessibilityLabel={`${label ?? placeholder}${text ? `, ${text}` : ''}`} style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, minHeight: 49, borderRadius: 11 }}>
          <T numberOfLines={1} tone={text ? 'text' : 'muted'} style={{ flex: 1 }}>{text || placeholder}</T>
          {!(onClear && text) && <Icon size={18} color={c.muted} />}
        </Press>
        {onClear && !!text && <IconButton icon={X} label="Clear" size={17} tone={c.muted} onPress={onClear} />}
      </View>
    </Labeled>
  );
}

function OptionList({ options, value, onPick, search, onSearch, loading, empty }: { options: Option[]; value: string | null; onPick: (o: Option) => void; search?: string; onSearch?: (v: string) => void; loading?: boolean; empty?: string }) {
  const c = useColors();
  return (
    <>
      {onSearch && <View style={{ paddingHorizontal: space.gutter, paddingBottom: 8 }}><SearchField value={search ?? ''} onChange={onSearch} /></View>}
      <ScrollView keyboardShouldPersistTaps="handled" style={{ flexShrink: 1 }}>
        {loading ? <RowBones n={4} lead={false} /> : options.length === 0 ? <T v="label" tone="muted" center style={{ padding: 32, fontWeight: '400' }}>{empty ?? 'Nothing matches'}</T>
          : options.map((o) => (
            <Press key={o.value} fill onPress={() => { tick(); onPick(o); }} accessibilityState={{ selected: o.value === value }} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 54, paddingHorizontal: space.gutter, paddingVertical: 8 }}>
              {o.avatar !== undefined && <Avatar name={o.label} uri={o.avatar} size={36} />}
              <View style={{ flex: 1 }}><T style={{ fontWeight: '500' }}>{o.label}</T>{!!o.sub && <T v="small" tone="muted" numberOfLines={1}>{o.sub}</T>}</View>
              {o.value === value && <Check size={19} color={c.text} strokeWidth={2.4} />}
            </Press>
          ))}
      </ScrollView>
    </>
  );
}

type PickProps = { label?: string; value: string | null; onChange: (v: string | null, o?: Option) => void; placeholder?: string; error?: string | null; hint?: string; optional?: boolean };
export function Select({ options, label, value, onChange, placeholder = 'Choose', error, hint, optional }: PickProps & { options: Option[] }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const shown = useMemo(() => options.filter((o) => o.label.toLowerCase().includes(q.trim().toLowerCase())), [options, q]);
  return (
    <>
      <Trigger label={label} error={error} hint={hint} optional={optional} placeholder={placeholder} text={options.find((o) => o.value === value)?.label ?? value} onPress={() => { setQ(''); setOpen(true); }} onClear={optional ? () => onChange(null) : undefined} />
      <Sheet open={open} onClose={() => setOpen(false)} title={label ?? placeholder}>
        <OptionList options={shown} value={value} search={q} onSearch={options.length > 9 ? setQ : undefined} onPick={(o) => { onChange(o.value, o); setOpen(false); }} empty="Nothing to choose from" />
      </Sheet>
    </>
  );
}

/** Search the server: people, projects, customers. `path(q)` returns a list URL, `map` a row's option. */
export function RemoteSelect({ path, map, label, value, valueLabel, onChange, placeholder = 'Choose', error, hint, optional }: PickProps & { path: (q: string) => string; map: (row: any) => Option; valueLabel?: string | null }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const [picked, setPicked] = useState<Option | null>(null);
  const settled = useSettled(q);
  const res = useGet<{ data: any[] }>(open ? path(encodeURIComponent(settled.trim())) : null);
  const text = !value ? null : picked?.value === value ? picked.label : valueLabel ?? 'Chosen';
  return (
    <>
      <Trigger label={label} error={error} hint={hint} optional={optional} placeholder={placeholder} text={text} onPress={() => { setQ(''); setOpen(true); }} onClear={optional ? () => onChange(null) : undefined} />
      <Sheet open={open} onClose={() => setOpen(false)} title={label ?? placeholder} tall>
        <OptionList options={(res.data?.data ?? []).map(map)} loading={res.isLoading} value={value} search={q} onSearch={setQ} onPick={(o) => { setPicked(o); onChange(o.value, o); setOpen(false); }} />
      </Sheet>
    </>
  );
}
export const PEOPLE = { path: (q: string) => `/api/people/search?q=${q}&types=EMPLOYEE&limit=40`, map: (p: any): Option => ({ value: p.id, label: p.name, sub: p.sub, avatar: p.avatar }) };
export const PROJECTS = { path: (q: string) => `/api/projects?search=${q}&limit=30`, map: (p: any): Option => ({ value: p.id, label: p.name, sub: [p.projectCode, p.clientId?.company].filter(Boolean).join(', ') }) };
export const CLIENTS = { path: (q: string) => `/api/clients?search=${q}&limit=30`, map: (p: any): Option => ({ value: p.id, label: p.company || p.userId?.name || p.clientCode, sub: p.company ? p.userId?.name : p.clientCode }) };

/** `value` is a Dhaka calendar day, YYYY-MM-DD. */
export function DateField({ value, onChange, min, max, ...rest }: Omit<PickProps, 'onChange'> & { onChange: (v: string | null) => void; min?: string; max?: string }) {
  const noon = (k: string) => new Date(Date.parse(`${k}T06:00:00Z`));
  const openPicker = () => DateTimePickerAndroid.open({
    mode: 'date', timeZoneName: 'Asia/Dhaka', value: noon(value ?? dayKey()), minimumDate: min ? noon(min) : undefined, maximumDate: max ? noon(max) : undefined,
    onValueChange: (_e, d) => { if (d) { tick(); onChange(dayKey(d)); } },
  });
  return <Trigger {...rest} icon={CalendarDays} placeholder={rest.placeholder ?? 'Pick a day'} text={value ? fmtDate(dayStartISO(value), { year: 'always' }) : null} onPress={openPicker} onClear={rest.optional ? () => onChange(null) : undefined} />;
}
/** `value` is HH:MM, 24-hour, Dhaka. */
export function TimeField({ value, onChange, ...rest }: Omit<PickProps, 'onChange'> & { onChange: (v: string) => void }) {
  const iso = (hm: string) => new Date(Date.parse(`2026-01-01T${hm}:00Z`) - 6 * 3_600_000);
  const openPicker = () => DateTimePickerAndroid.open({
    mode: 'time', is24Hour: false, timeZoneName: 'Asia/Dhaka', value: iso(value ?? '10:00'),
    onValueChange: (_e, d) => { if (d) { tick(); onChange(new Date(d.getTime() + 6 * 3_600_000).toISOString().slice(11, 16)); } },
  });
  return <Trigger {...rest} icon={Clock} placeholder={rest.placeholder ?? 'Pick a time'} text={value ? fmtTime(iso(value)) : null} onPress={openPicker} />;
}

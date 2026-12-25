import { useEffect, useMemo, useRef, useState } from 'react';
import { View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { usePreventRemove } from 'expo-router/react-navigation';
import { space } from '@/theme';
import { ApiError, api, type Rec } from '@/lib/api';
import { refreshAll, useGet } from '@/lib/query';
import { useMe, useSession } from '@/lib/session';
import { reject } from '@/lib/haptics';
import { FORMS, type FormField } from '@/modules/forms';
import { Bone, Button, DateField, Field, Labeled, LoadError, PhotoField, RemoteSelect, Rise, Screen, Select, T, TimeField, Toggle, useBack, useOverlay } from '@/ui';

const ORGANIZER: Record<string, true> = { event: true, todo: true, note: true };

export default function Form() {
  const { key, id, ...params } = useLocalSearchParams<Record<string, string>>();
  const def = FORMS[key!];
  const me = useMe();
  const config = useGet(def?.needsConfig ? '/api/config' : null);
  const saved = useGet(id && def?.load ? def.load.path(id) : null, { staleTime: 0, gcTime: 0 });
  const orgs = useOrganizers(!!ORGANIZER[key!]);
  if (!def) return <Screen title="Page not found"><View /></Screen>;
  const title = id ? def.edit ?? def.title : def.title;
  const waiting = (def.needsConfig && !config.data) || (id && !saved.data) || !orgs.ready;
  const failed = config.error ?? saved.error ?? orgs.error;
  if (failed && waiting) return <Screen title={title}><LoadError error={failed} retry={() => { config.refetch(); saved.refetch(); }} /></Screen>;
  if (waiting) return <Screen title={title}><View style={{ padding: space.gutter, gap: 22 }}>{[0, 1, 2, 3].map((i) => <View key={i} style={{ gap: 8 }}><Bone w={90} h={13} /><Bone h={52} r={12} /></View>)}</View></Screen>;
  return <Fields def={def} title={title} ctx={{ me, config: config.data?.data ?? {}, params: { ...params, ...orgs.params } }} first={id ? def.load!.toValues(saved.data!.data) : undefined} />;
}

/** Calendars and to-do lists come from each organizer; forms only need the names. */
function useOrganizers(on: boolean) {
  const list = useGet<{ data: Rec[] }>(on ? '/api/organizer/organizers' : null);
  const [params, setParams] = useState<Rec | null>(null);
  const [error, setError] = useState<unknown>(null);
  useEffect(() => {
    if (!on || !list.data) return;
    const live = list.data.data.filter((o) => o.status === 'ACTIVE');
    Promise.all(live.map((o) => api.get(`/api/organizer/organizers/${o.id}`))).then((all) => {
      const many = all.length > 1;
      const from = (k: string) => all.flatMap((r) => (r.data[k] as Rec[]).map((x) => ({ value: x.id, label: many ? r.data.name : x.name, sub: many ? x.name : null })));
      setParams({ _calendars: from('calendars'), _lists: from('lists'), _organizers: live.map((o) => ({ value: o.id, label: o.name })) });
    }).catch(setError);
  }, [on, list.data]);
  return { ready: !on || !!params, params: params ?? {}, error: error ?? list.error };
}

function Fields({ def, title, ctx, first }: { def: (typeof FORMS)[string]; title: string; ctx: { me: any; config: Rec; params: Rec }; first?: Rec }) {
  const { can } = useSession();
  const { say, ask } = useOverlay();
  const router = useRouter();
  const back = useBack();
  const start = useMemo(() => first ?? def.start?.(ctx) ?? {}, []); // eslint-disable-line react-hooks/exhaustive-deps
  const [v, setV] = useState<Rec>(start);
  const [errors, setErrors] = useState<Record<string, string | undefined>>({});
  const [busy, setBusy] = useState(false);
  const [dirty, setDirty] = useState(false);
  const leaving = useRef(false);
  const optionsOf = (f: FormField) => (typeof f.options === 'function' ? f.options(ctx, v) : f.options ?? []);
  const fields = def.fields.filter((f) => (!f.show || f.show(v, ctx)) && can(f.perm));

  // One choice is no choice: fill it in.
  useEffect(() => { for (const f of fields) if (f.type === 'select' && !f.optional && !v[f.key]) { const o = optionsOf(f); if (o.length === 1) setV((x) => ({ ...x, [f.key]: o[0]!.value })); } }); // eslint-disable-line react-hooks/exhaustive-deps
  usePreventRemove(dirty && !busy, ({ data }: any) => {
    if (leaving.current) { return; }
    ask({ title: 'Leave without saving?', yes: 'Leave', danger: true }).then((ok) => { if (ok) { leaving.current = true; setDirty(false); setTimeout(() => (data?.action ? router.back() : back()), 60); } });
  });
  const set = (k: string) => (x: any) => { setDirty(true); setErrors((e) => ({ ...e, [k]: undefined, form: undefined })); setV((o) => ({ ...o, [k]: x, ...(k === 'venture' ? { category: null } : {}) })); };

  async function save() {
    const bad: Record<string, string | undefined> = {};
    for (const f of fields) {
      const x = v[f.key];
      if (!f.optional && f.type !== 'toggle' && (x == null || String(x).trim() === '')) bad[f.key] = f.type === 'select' || f.type === 'remote' || f.type === 'date' || f.type === 'time' ? `Choose ${article(f.label)}` : `Enter ${article(f.label)}`;
      if (f.type === 'money' && x && !(Number(String(x).replace(/,/g, '')) > 0)) bad[f.key] = 'Enter an amount above zero';
      if (f.type === 'email' && x && !/^\S+@\S+\.\S+$/.test(String(x).trim())) bad[f.key] = 'Enter a valid email address';
    }
    if (!Object.keys(bad).length) Object.assign(bad, Object.fromEntries(Object.entries(def.check?.(v) ?? {}).filter(([, m]) => m)));
    setErrors(bad);
    if (Object.keys(bad).length) { reject(); return; }
    setBusy(true);
    try {
      const { method, path, body } = def.request(v, ctx);
      const res = await api.request(method, path, body);
      setDirty(false); leaving.current = true;
      refreshAll(...def.refresh);
      say(def.done);
      const to = first ? null : def.opens?.(res.data ?? res);
      setTimeout(() => (to && !to.endsWith('undefined') ? router.replace(to as any) : back()), 0);
    } catch (e) {
      const b = (e as ApiError).body ?? {};
      const from = Object.fromEntries(Object.entries((b.details?.fieldErrors ?? {}) as Record<string, string[]>).map(([k, m]) => [k, m[0]]));
      const known = (k: string) => fields.some((f) => f.key === k);
      const named = b.field && known(b.field) ? { [b.field]: (e as Error).message } : Object.fromEntries(Object.entries(from).filter(([k]) => known(k)));
      setErrors(Object.keys(named).length ? named : { form: (e as Error).message });
      reject(); setBusy(false);
    }
  }
  return (
    <Screen title={title} form footer={<Button label={def.submit} grow busy={busy} onPress={save} />}>
      <View style={{ paddingHorizontal: space.gutter, gap: 20, paddingTop: 4 }}>
        {fields.map((f, i) => <Rise key={f.key} i={i}><One f={f} v={v} error={errors[f.key]} set={set(f.key)} options={f.type === 'select' ? optionsOf(f) : []} /></Rise>)}
        {errors.form && <T v="label" tone="danger" accessibilityLiveRegion="polite">{errors.form}</T>}
      </View>
    </Screen>
  );
}
const article = (label: string) => { const l = label.charAt(0).toLowerCase() + label.slice(1); return /^(first|last|details|notes)/.test(l) ? `the ${l}` : /^(starts|ends|due|paid on|assigned to|charge to|what)/.test(l) ? 'this' : `${/^[aeiou]/.test(l) ? 'an' : 'a'} ${l}`; };

function One({ f, v, error, set, options }: { f: FormField; v: Rec; error?: string; set: (x: any) => void; options: any[] }) {
  const p = { label: f.label, error, hint: f.hint, optional: f.optional };
  const x = v[f.key] ?? null;
  switch (f.type) {
    case 'long': return <Field {...p} multiline value={x ?? ''} onChangeText={set} placeholder={f.placeholder} />;
    case 'money': return <Field {...p} prefix="৳" keyboardType="decimal-pad" value={x ?? ''} onChangeText={(t) => set(t.replace(/[^\d.]/g, ''))} />;
    case 'email': return <Field {...p} value={x ?? ''} onChangeText={set} keyboardType="email-address" autoCapitalize="none" autoCorrect={false} />;
    case 'phone': return <Field {...p} value={x ?? ''} onChangeText={set} keyboardType="phone-pad" />;
    case 'date': return <DateField {...p} value={x} onChange={set} />;
    case 'time': return <TimeField {...p} value={x} onChange={set} />;
    case 'select': return <Select {...p} options={options} value={x} onChange={set} />;
    case 'remote': return <RemoteSelect {...p} {...f.remote!} value={x} valueLabel={f.valueLabel?.(v)} onChange={set} />;
    case 'photo': return <PhotoField {...p} value={x} onChange={set} />;
    case 'toggle': return <Labeled error={error}><View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 48 }}><T v="label">{f.label}</T><Toggle label={f.label} value={!!x} onChange={set} /></View></Labeled>;
    default: return <Field {...p} value={x ?? ''} onChangeText={set} placeholder={f.placeholder} autoCapitalize="sentences" />;
  }
}

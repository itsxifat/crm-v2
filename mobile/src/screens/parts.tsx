/** Pieces the detail pages share: stages, contact buttons, conversations. */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Linking, TextInput, View } from 'react-native';
import { useRouter } from 'expo-router';
import Animated, { useAnimatedStyle, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';
import { ArrowUp, Mail, MessageCircle, Phone, PhoneOutgoing, Smartphone } from 'lucide-react-native';
import { ease, radius, space, useColors, useReducedMotion } from '@/theme';
import { api, type Rec } from '@/lib/api';
import { ago } from '@/lib/format';
import { labelOf, toneOf } from '@/lib/status';
import { useMe } from '@/lib/session';
import { Avatar, Bone, Empty, LoadError, MenuSheet, Press, Rise, Screen, T, WaitingMark, useOverlay } from '@/ui';

/** A record that loads into a page: bones first, then the page, or what went wrong. */
export function Loaded({ query, title, children }: { query: { data: any; isError: boolean; error: unknown; refetch: () => any }; title?: string; children: (data: Rec) => ReactNode }) {
  if (query.data) return <>{children(query.data)}</>;
  if (query.isError) return <Screen title={title} big={false}><LoadError error={query.error} retry={query.refetch} /></Screen>;
  return <Screen title={title} big={false}><View style={{ padding: space.gutter, gap: 14 }}><Bone w="78%" h={28} r={8} /><Bone w="44%" h={14} /><Bone h={52} r={14} style={{ marginTop: 14 }} /><Bone h={190} r={16} style={{ marginTop: 14 }} /></View></Screen>;
}

/** Where something stands on a fixed path. The bar fills segment by segment. */
export function Steps({ steps, value, onPress }: { steps: string[]; value: string; onPress?: () => void }) {
  const c = useColors();
  const at = steps.indexOf(value);
  const off = at < 0;   // lost, cancelled, on hold: outside the path
  return (
    <Press onPress={onPress} disabled={!onPress} accessibilityLabel={`${labelOf(value)}${off ? '' : `, step ${at + 1} of ${steps.length}`}`} accessibilityHint={onPress ? 'Changes it' : undefined} style={{ paddingHorizontal: space.gutter, paddingVertical: 8, gap: 9, opacity: 1 }}>
      <View style={{ flexDirection: 'row', gap: 5 }}>{steps.map((s, i) => <Segment key={s} on={!off && i <= at} i={i} color={off ? c.tone[toneOf(value)].solid : c.tone[toneOf(value)].solid} />)}</View>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}><T v="label" color={c.tone[toneOf(value)].fg}>{labelOf(value)}</T>{onPress && <T v="label" tone="muted" style={{ fontWeight: '400' }}>Change</T>}</View>
    </Press>
  );
}
function Segment({ on, i, color }: { on: boolean; i: number; color: string }) {
  const c = useColors();
  const reduced = useReducedMotion();
  const p = useSharedValue(0);
  useEffect(() => { p.value = withDelay(on && !reduced ? i * 70 : 0, withTiming(on ? 1 : 0, { duration: reduced ? 0 : 260, easing: ease })); }, [on, i, p, reduced]);
  const fill = useAnimatedStyle(() => ({ width: `${p.value * 100}%` }));
  return <View style={{ flex: 1, height: 6, borderRadius: 3, backgroundColor: c.press, overflow: 'hidden' }}><Animated.View style={[{ height: 6, borderRadius: 3, backgroundColor: color }, fill]} /></View>;
}

const dialable = (n?: string | null) => { const d = String(n ?? '').replace(/[\s()-]/g, ''); return /^\+?\d{5,16}$/.test(d) ? d : null; };
export function Contact({ phone, email, target }: { phone?: string | null; email?: string | null; target?: { type: 'client' | 'lead'; id: string } }) {
  const c = useColors();
  const me = useMe();
  const { say } = useOverlay();
  const [pick, setPick] = useState(false);
  const tel = dialable(phone);
  const mail = email && /^[^\s*•]+@[^\s*•]+$/.test(email) ? email : null;
  const open = (url: string) => Linking.openURL(url).catch(() => say('No app on this phone can open that', { bad: true }));
  const viaDesk = async () => { try { await api.post('/api/telephony/originate', tel ? { to: tel } : { target }); say('Pick up your office phone'); } catch (e) { say((e as Error).message, { bad: true }); } };
  // Bangladesh numbers are often written without the country code; WhatsApp needs it.
  const wa = tel && tel.replace(/^\+/, '').replace(/^0(?=1\d{9}$)/, '880');
  const items = [
    (tel || (target && phone && me.modules.phone)) && { label: 'Call', icon: Phone, run: () => (me.modules.phone ? setPick(true) : open(`tel:${tel}`)) },
    wa && { label: 'WhatsApp', icon: MessageCircle, run: () => open(`https://wa.me/${wa}`) },
    mail && { label: 'Email', icon: Mail, run: () => open(`mailto:${mail}`) },
  ].filter(Boolean) as { label: string; icon: any; run: () => void }[];
  if (!items.length) return null;
  return (
    <View style={{ flexDirection: 'row', gap: 10, paddingHorizontal: space.gutter, marginVertical: 12 }}>
      {items.map((i) => (
        <Press key={i.label} haptic scale={0.94} onPress={i.run} accessibilityLabel={i.label} style={{ flex: 1, minHeight: 62, borderRadius: radius.lg, backgroundColor: c.subtle, alignItems: 'center', justifyContent: 'center', gap: 5, paddingVertical: 10 }}>
          <i.icon size={20} color={c.text} strokeWidth={1.9} /><T v="small" style={{ fontWeight: '500' }}>{i.label}</T>
        </Press>
      ))}
      <MenuSheet open={pick} onClose={() => setPick(false)} title={tel ?? 'Call'} items={[
        ...(tel ? [{ label: 'Call from this phone', icon: Smartphone, onPress: () => open(`tel:${tel}`) }] : []), { label: 'Ring my office phone', icon: PhoneOutgoing, sub: `Extension ${me.modules.extension ?? ''}`, onPress: viaDesk },
      ]} />
    </View>
  );
}

type Message = { id: string; content: string; createdAt: string; who: Rec | null };
export function Thread({ messages, empty }: { messages: Message[]; empty: { icon: any; title: string } }) {
  const c = useColors();
  const me = useMe();
  if (!messages.length) return <Empty {...empty} />;
  return (
    <View style={{ paddingHorizontal: space.gutter, gap: 4 }}>
      {messages.map((m, i) => {
        const mine = (m.who?.id ?? m.who?._id) === me.user.id;
        const joined = i > 0 && (messages[i - 1]!.who?.id ?? messages[i - 1]!.who?._id) === (m.who?.id ?? m.who?._id) && +new Date(m.createdAt) - +new Date(messages[i - 1]!.createdAt) < 600_000;
        return (
          <Rise key={m.id} i={i}>
            <View style={{ flexDirection: 'row', gap: 10, justifyContent: mine ? 'flex-end' : 'flex-start', marginTop: joined ? 0 : 12 }}>
              {!mine && <View style={{ width: 30 }}>{!joined && <Avatar name={m.who?.name} uri={m.who?.avatar} size={30} />}</View>}
              <View style={{ maxWidth: '80%', alignItems: mine ? 'flex-end' : 'flex-start', gap: 3 }}>
                {!joined && <T v="small" tone="muted">{mine ? ago(m.createdAt) : `${m.who?.name ?? 'Someone'}, ${ago(m.createdAt)}`}</T>}
                <View style={{ backgroundColor: mine ? c.primary : c.subtle, borderRadius: 18, paddingHorizontal: 14, paddingVertical: 9 }}><T v="body" selectable tone={mine ? 'onPrimary' : 'text'} style={{ fontSize: 15, lineHeight: 21 }}>{m.content}</T></View>
              </View>
            </View>
          </Rise>
        );
      })}
    </View>
  );
}
export function Composer({ placeholder, send }: { placeholder: string; send: (text: string) => Promise<unknown> }) {
  const c = useColors();
  const { say } = useOverlay();
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const input = useRef<any>(null);
  const ready = !!text.trim() && !busy;
  async function go() {
    if (!ready) return;
    setBusy(true);
    try { await send(text.trim()); setText(''); } catch (e) { say((e as Error).message, { bad: true }); } finally { setBusy(false); }
  }
  return (
    <View style={{ flex: 1, flexDirection: 'row', alignItems: 'flex-end', backgroundColor: c.subtle, borderRadius: 24, paddingLeft: 16, paddingRight: 5, paddingVertical: 5, gap: 6 }}>
      <TextInput ref={input} value={text} onChangeText={setText} placeholder={placeholder} placeholderTextColor={c.muted} accessibilityLabel={placeholder} multiline cursorColor={c.text} style={{ flex: 1, maxHeight: 120, minHeight: 38, paddingVertical: 8, fontFamily: 'Inter', fontSize: 16, color: c.text }} />
      <Press haptic scale={0.88} onPress={go} disabled={!ready} accessibilityLabel="Send" style={{ width: 38, height: 38, borderRadius: 19, backgroundColor: ready || busy ? c.primary : c.press, alignItems: 'center', justifyContent: 'center', opacity: 1 }}>
        {busy ? <WaitingMark size={20} color={c.onPrimary} /> : <ArrowUp size={20} color={ready ? c.onPrimary : c.muted} strokeWidth={2.4} />}
      </Press>
    </View>
  );
}
export const useGo = () => { const r = useRouter(); return (to: string) => r.push(to as any); };

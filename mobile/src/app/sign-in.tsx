import { useRef, useState } from 'react';
import { View } from 'react-native';
import Animated, { FadeInDown, FadeIn, LinearTransition } from 'react-native-reanimated';
import { KeyboardAwareScrollView } from 'react-native-keyboard-controller';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ChevronDown } from 'lucide-react-native';
import { space, useColors } from '@/theme';
import { ApiError, DEFAULT_SERVER, getServer, setServer } from '@/lib/api';
import { useSession } from '@/lib/session';
import { reject } from '@/lib/haptics';
import { Button, Field, LockingMark, MenuSheet, Press, Sheet, T } from '@/ui';

const DEMO = 'https://demo-crm.enfinito.cloud';
const host = (url: string) => url.replace(/^https?:\/\//, '');
const ALLOW_HTTP = __DEV__;

export default function SignIn() {
  const c = useColors();
  const inset = useSafeAreaInsets();
  const { signIn, notice } = useSession();
  const [id, setId] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [server, setShownServer] = useState(getServer());
  const [menu, setMenu] = useState(false);
  const [custom, setCustom] = useState(false);
  const [typed, setTyped] = useState('');
  const [typedError, setTypedError] = useState<string | null>(null);
  const [forgot, setForgot] = useState(false);
  const next = useRef<any>(null);

  const choose = (url: string) => { setServer(url); setShownServer(url); setError(null); };
  function saveCustom() {
    const v = typed.trim().replace(/\/+$/, '');
    const url = /^https?:\/\//.test(v) ? v : `https://${v}`;
    if (!/^https?:\/\/[^\s/]+$/.test(url) || (!ALLOW_HTTP && url.startsWith('http:'))) { setTypedError('Enter an address like https://crm.example.com'); return; }
    choose(url); setCustom(false);
  }
  async function go() {
    if (!id.trim() || !password) { setError('Enter your sign-in and password'); reject(); return; }
    setBusy(true); setError(null);
    try { await signIn(id.trim(), { password }); } catch (e) { setError((e as ApiError).message); reject(); setBusy(false); }
  }
  const step = (i: number) => FadeInDown.delay(260 + i * 60).duration(360);
  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <KeyboardAwareScrollView bottomOffset={90} keyboardShouldPersistTaps="handled" contentContainerStyle={{ flexGrow: 1, justifyContent: 'center', padding: 28, paddingTop: inset.top + 32, paddingBottom: inset.bottom + 24 }}>
        <LockingMark size={76} delay={120} />
        <Animated.View entering={step(0)} style={{ marginTop: 28, marginBottom: 28 }}><T v="display">Enfinito CRM</T></Animated.View>
        <Animated.View layout={LinearTransition.duration(180)} style={{ gap: 16 }}>
          <Animated.View entering={step(1)}>
            <Field label="Email, phone or Client ID" value={id} onChangeText={setId} autoCapitalize="none" autoCorrect={false} keyboardType="email-address" autoComplete="username" returnKeyType="next" onSubmitEditing={() => next.current?.focus()} submitBehavior="submit" />
          </Animated.View>
          <Animated.View entering={step(2)}>
            <Field ref={next} label="Password" secret value={password} onChangeText={setPassword} autoComplete="current-password" autoCapitalize="none" returnKeyType="go" onSubmitEditing={go} error={error ?? notice} />
          </Animated.View>
          <Animated.View entering={step(3)} style={{ gap: 6 }}>
            <Button label="Sign in" onPress={go} busy={busy} style={{ marginTop: 6 }} />
            <Button label="Forgot password" kind="ghost" onPress={() => setForgot(true)} />
          </Animated.View>
        </Animated.View>
      </KeyboardAwareScrollView>
      <Animated.View entering={FadeIn.delay(700)} style={{ alignItems: 'center', paddingBottom: inset.bottom + 10 }}>
        <Press onPress={() => setMenu(true)} accessibilityLabel={`CRM address, ${host(server)}`} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 48, paddingHorizontal: 16 }}>
          <T v="small" tone="muted">{host(server)}</T><ChevronDown size={15} color={c.muted} />
        </Press>
      </Animated.View>
      <MenuSheet open={menu} onClose={() => setMenu(false)} title="CRM address" items={[
        { label: 'Enfinito CRM', sub: host(DEFAULT_SERVER), selected: server === DEFAULT_SERVER, onPress: () => choose(DEFAULT_SERVER) },
        { label: 'Demo', sub: host(DEMO), selected: server === DEMO, onPress: () => choose(DEMO) },
        { label: 'Another address', sub: server !== DEFAULT_SERVER && server !== DEMO ? host(server) : undefined, selected: server !== DEFAULT_SERVER && server !== DEMO, onPress: () => { setTyped(server); setTypedError(null); setTimeout(() => setCustom(true), 260); } },
      ]} />
      <Sheet open={custom} onClose={() => setCustom(false)} title="Another address" footer={<Button label="Use this address" grow onPress={saveCustom} />}>
        <View style={{ paddingHorizontal: space.gutter }}><Field autoFocus value={typed} onChangeText={setTyped} error={typedError} autoCapitalize="none" autoCorrect={false} keyboardType="url" accessibilityLabel="CRM address" onSubmitEditing={saveCustom} /></View>
      </Sheet>
      <Forgot open={forgot} onClose={() => setForgot(false)} start={id.includes('@') ? id : ''} />
    </View>
  );
}

function Forgot({ open, onClose, start }: { open: boolean; onClose: () => void; start: string }) {
  const [email, setEmail] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const value = email ?? start;
  async function send() {
    setBusy(true); setError(null);
    try {
      const res = await fetch(`${getServer()}/api/account-recovery/request`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'User-Agent': 'EnfinitoCRM-Android/1.0' }, body: JSON.stringify({ email: value.trim() }) });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(j.error ?? 'Could not send the request');
      setSent(j.message ?? 'If that account exists, an email is on its way');
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }
  return (
    <Sheet open={open} onClose={() => { setSent(null); onClose(); }} title="Reset your password" footer={sent ? <Button label="Done" grow onPress={() => { setSent(null); onClose(); }} /> : <Button label="Send reset email" grow busy={busy} disabled={!value.includes('@')} onPress={send} />}>
      <View style={{ paddingHorizontal: space.gutter }}>
        {sent ? <T tone="muted">{sent}</T> : <Field label="Email" value={value} onChangeText={setEmail} error={error} autoCapitalize="none" keyboardType="email-address" autoComplete="email" />}
      </View>
    </Sheet>
  );
}

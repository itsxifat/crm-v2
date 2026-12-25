/** What stands between signing in and the app: a new password, a profile, an update. */
import { useState } from 'react';
import { Linking, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { KeyboardAwareScrollView } from 'react-native-keyboard-controller';
import { Check, CloudOff, Download, UserCircle } from 'lucide-react-native';
import { space, useColors } from '@/theme';
import { APP_VERSION, ApiError, api, getServer } from '@/lib/api';
import { useSession, type Me } from '@/lib/session';
import { Button, Empty, Field, LockingMark, T, WaitingMark, useOverlay } from '@/ui';
import { WebPage } from './web';

export type Block = 'update' | 'password' | 'onboarding' | 'verification' | 'company';
const older = (a: string, b: string) => { const x = a.split('.').map(Number), y = b.split('.').map(Number); for (let i = 0; i < 3; i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) < (y[i] ?? 0); return false; };
export function blockOf(me: Me): Block | null {
  if (older(APP_VERSION, me.minAppVersion ?? '0')) return 'update';
  if (me.user.mustChangePassword) return 'password';
  if (me.user.needsOnboarding) return 'onboarding';
  if (me.user.needsVerification) return 'verification';
  if (me.user.role === 'CLIENT' && me.companies.length > 1 && !me.user.activeClientId) return 'company';
  return null;
}

export function Gate({ block }: { block: Block | null }) {
  const { offline, signOut, reload } = useSession();
  if (block === 'password') return <NewPassword />;
  if (block === 'company') return <PickCompany />;
  if (block === 'update') return <Centre><Empty icon={Download} title="Update the app" text="This version no longer works with the CRM" action="Get the new version" onAction={() => Linking.openURL(getServer())} /></Centre>;
  if (block) return <WebPage to={block === 'onboarding' ? '/admin/profile' : '/freelancer/verification'} title={block === 'onboarding' ? 'Complete your profile' : 'Verify your identity'} icon={UserCircle} done={{ label: 'Done', run: reload }} leave={{ label: 'Sign out', run: signOut }} />;
  return offline ? <Centre><Empty icon={CloudOff} title="No connection" text="Trying again" /></Centre> : <Centre><WaitingMark size={64} /></Centre>;
}
function Centre({ children }: { children: React.ReactNode }) {
  const c = useColors();
  return <View style={{ flex: 1, backgroundColor: c.bg, alignItems: 'center', justifyContent: 'center' }}>{children}</View>;
}

// Same rules as lib/passwordPolicy.js in the CRM.
export const RULES: [string, (v: string) => boolean][] = [
  ['At least 8 characters', (v) => v.length >= 8], ['An uppercase letter', (v) => /[A-Z]/.test(v)], ['A lowercase letter', (v) => /[a-z]/.test(v)],
  ['A number', (v) => /[0-9]/.test(v)], ['A symbol', (v) => /[^A-Za-z0-9]/.test(v)],
];
export function PasswordRules({ value }: { value: string }) {
  const c = useColors();
  return (
    <View style={{ gap: 6 }}>
      {RULES.map(([label, test]) => { const ok = test(value); return (
        <View key={label} accessible accessibilityLabel={`${label}, ${ok ? 'done' : 'missing'}`} style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
          <Check size={15} strokeWidth={3} color={ok ? c.tone.green.solid : c.line} /><T v="small" tone={ok ? 'text' : 'muted'}>{label}</T>
        </View>); })}
    </View>
  );
}

function NewPassword() {
  const c = useColors();
  const inset = useSafeAreaInsets();
  const { me, reload, signOut } = useSession();
  const { say } = useOverlay();
  const client = me?.user.role === 'CLIENT';
  const [old, setOld] = useState('');
  const [next, setNext] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ready = RULES.every(([, t]) => t(next)) && (client || old);
  async function save() {
    setBusy(true); setError(null);
    try {
      if (client) await api.patch('/api/client/profile', { newPassword: next });
      else await api.patch('/api/account', { oldPassword: old, newPassword: next });
      await reload();
      say('Password saved');
    } catch (e) { setError((e as ApiError).message); } finally { setBusy(false); }
  }
  return (
    <KeyboardAwareScrollView bottomOffset={40} keyboardShouldPersistTaps="handled" style={{ backgroundColor: c.bg }} contentContainerStyle={{ padding: space.gutter, paddingTop: inset.top + 48, paddingBottom: inset.bottom + 32, gap: 20, flexGrow: 1 }}>
      <LockingMark size={52} />
      <T v="title">Choose a new password</T>
      {!client && <Field label="Current password" secret value={old} onChangeText={setOld} autoComplete="current-password" />}
      <Field label="New password" secret value={next} onChangeText={setNext} autoComplete="new-password" error={error} />
      <PasswordRules value={next} />
      <Button label="Save password" onPress={save} busy={busy} disabled={!ready} />
      <Button label="Sign out" kind="ghost" onPress={signOut} />
    </KeyboardAwareScrollView>
  );
}

function PickCompany() {
  const c = useColors();
  const { me, pickCompany } = useSession();
  const inset = useSafeAreaInsets();
  const { say } = useOverlay();
  const [busy, setBusy] = useState<string | null>(null);
  return (
    <View style={{ flex: 1, backgroundColor: c.bg, padding: space.gutter, paddingTop: inset.top + 48, gap: 12 }}>
      <LockingMark size={52} />
      <T v="title" style={{ marginBottom: 12, marginTop: 8 }}>Choose a company</T>
      {me?.companies.map((x) => <Button key={x.id} label={x.name} kind="secondary" busy={busy === x.id} onPress={async () => { setBusy(x.id); try { await pickCompany(x.id); } catch (e) { say((e as Error).message, { bad: true }); setBusy(null); } }} />)}
    </View>
  );
}

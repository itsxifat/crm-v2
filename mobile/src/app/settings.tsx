import { useEffect, useState } from 'react';
import { Linking, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useIsFocused } from 'expo-router';
import { Bell, Building2, Fingerprint, KeyRound, LogOut, Smartphone, UserCircle } from 'lucide-react-native';
import { space, useAppearance, useColors, type Scheme } from '@/theme';
import { APP_VERSION, ApiError, api, getServer } from '@/lib/api';
import { useMe, useSession } from '@/lib/session';
import { askPushPermission, pushPermission, startPush } from '@/lib/push';
import { webRoute } from '@/modules/catalogue';
import { Avatar, Button, Divider, Field, Group, MenuSheet, Row, Screen, Section, Segmented, Sheet, T, Toggle, useOverlay } from '@/ui';
import { PasswordRules, RULES } from '@/screens/gate';

export default function Settings() {
  const c = useColors();
  const router = useRouter();
  const me = useMe();
  const { signOut, lockOn, setLock, pickCompany } = useSession();
  const { scheme, setScheme } = useAppearance();
  const { say, ask } = useOverlay();
  const focused = useIsFocused();
  const [allowed, setAllowed] = useState<boolean | null>(null), [password, setPassword] = useState(false), [companies, setCompanies] = useState(false);
  useEffect(() => { if (focused) pushPermission().then(setAllowed); }, [focused]);
  const icon = (I: any) => <I size={20} color={c.text} strokeWidth={1.9} />;
  const role = me.user.role, staff = !['CLIENT', 'FREELANCER', 'VENDOR'].includes(role);
  const profile = staff ? '/admin/profile' : `/${role.toLowerCase()}/${role === 'CLIENT' ? 'profile' : 'account'}`;
  const company = me.companies.find((x) => x.id === me.user.activeClientId);
  async function lock(on: boolean) { if (!(await setLock(on))) say(on ? 'Set a screen lock on this phone first' : 'The lock is still on', { bad: true }); }
  async function notifications() {
    if (allowed) { router.push('/notifications'); return; }
    if (await askPushPermission()) { setAllowed(true); await startPush(me); say('Notifications are on'); } else Linking.openSettings();
  }
  return (
    <Screen title="Settings">
      <View style={{ alignItems: 'center', gap: 4, paddingBottom: 20 }}>
        <Avatar name={me.user.name} uri={me.user.avatar} size={84} /><T v="heading" style={{ marginTop: 10 }}>{me.user.name}</T><T v="label" tone="muted" style={{ fontWeight: '400' }}>{me.user.email}</T>
      </View>
      <View style={{ paddingHorizontal: space.gutter }}><Segmented value={scheme} onChange={(v) => setScheme(v as Scheme)} options={[{ value: 'system', label: 'Automatic' }, { value: 'light', label: 'Light' }, { value: 'dark', label: 'Dark' }]} /></View>
      <Group style={{ marginTop: 20 }}>
        <Row title="Notifications" sub={allowed === false ? 'Off' : null} lead={icon(Bell)} chevron onPress={notifications} /><Divider inset={54} />
        <Row title="Lock the app" sub="Fingerprint, face or PIN" lead={icon(Fingerprint)} right={<Toggle label="Lock the app" value={lockOn} onChange={lock} />} /><Divider inset={54} />
        <Row title="Phones signed in" lead={icon(Smartphone)} chevron onPress={() => router.push('/devices')} />
      </Group>
      <Section title="Account">
        <Group>
          {me.companies.length > 1 && <><Row title={company?.name ?? 'Company'} sub="Switch company" lead={icon(Building2)} chevron onPress={() => setCompanies(true)} /><Divider inset={54} /></>}
          <Row title="Profile" lead={icon(UserCircle)} chevron onPress={() => router.push(webRoute(profile, 'Profile') as any)} /><Divider inset={54} />
          <Row title="Change password" lead={icon(KeyRound)} chevron onPress={() => setPassword(true)} /><Divider inset={54} />
          <Row title="Sign out" danger lead={<LogOut size={20} color={c.danger} strokeWidth={1.9} />} onPress={async () => { if (await ask({ title: 'Sign out?', yes: 'Sign out', danger: true })) signOut(); }} />
        </Group>
      </Section>
      <T v="small" tone="muted" center style={{ marginTop: 28 }}>{me.company}, version {APP_VERSION}{'\n'}{getServer().replace(/^https?:\/\//, '')}</T>
      <MenuSheet open={companies} onClose={() => setCompanies(false)} title="Company" items={me.companies.map((x) => ({ label: x.name, sub: x.code ?? undefined, selected: x.id === me.user.activeClientId, onPress: () => { pickCompany(x.id).then(() => { say(x.name); router.replace('/'); }).catch((e) => say(e.message, { bad: true })); } }))} />
      <Password open={password} onClose={() => setPassword(false)} client={role === 'CLIENT'} />
    </Screen>
  );
}
function Password({ open, onClose, client }: { open: boolean; onClose: () => void; client: boolean }) {
  const { say } = useOverlay();
  const [old, setOld] = useState(''), [next, setNext] = useState(''), [busy, setBusy] = useState(false), [error, setError] = useState<string | null>(null);
  async function save() {
    setBusy(true); setError(null);
    try { await api.patch(client ? '/api/client/profile' : '/api/account', { oldPassword: old, newPassword: next }); setOld(''); setNext(''); onClose(); say('Password changed'); } catch (e) { setError((e as ApiError).message); } finally { setBusy(false); }
  }
  return (
    <Sheet open={open} onClose={onClose} title="Change password" footer={<Button label="Change password" grow busy={busy} disabled={!old || !RULES.every(([, t]) => t(next))} onPress={save} />}>
      <View style={{ paddingHorizontal: space.gutter, gap: 16 }}>
        <Field label="Current password" secret value={old} onChangeText={setOld} autoComplete="current-password" /><Field label="New password" secret value={next} onChangeText={setNext} autoComplete="new-password" error={error} /><PasswordRules value={next} />
      </View>
    </Sheet>
  );
}

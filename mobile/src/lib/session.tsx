import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type PropsWithChildren } from 'react';
import { AppState } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as LocalAuthentication from 'expo-local-authentication';
import { ApiError, api, chooseCompany, onSessionEnd, recallServer, setServer, signIn as apiSignIn, signOut as apiSignOut, type Rec } from './api';
import { clearSession, readSession } from './store';
import { dropCache, queryClient, restoreCache, saveCache } from './query';
import { forgetPush, startPush } from './push';

export type Me = {
  user: Rec; permissions: string[]; companies: { id: string; name: string; code: string | null; logo: string | null }[];
  modules: { phone: boolean; extension: string | null; mail: boolean; push: boolean };
  company: string; unread: number; minAppVersion: string;
};
export type Phase = 'loading' | 'out' | 'in';

type Session = {
  phase: Phase; me: Me | null; notice: string | null; locked: boolean; lockOn: boolean; offline: boolean;
  signIn: (id: string, secret: { password?: string; otp?: string }) => Promise<void>;
  signOut: () => Promise<void>;
  reload: () => Promise<void>;
  pickCompany: (id: string) => Promise<void>;
  can: (perm?: string | string[]) => boolean;
  unlock: () => Promise<boolean>;
  setLock: (on: boolean) => Promise<boolean>;
};

const Ctx = createContext<Session | null>(null);
export const useSession = () => useContext(Ctx)!;
export const useMe = () => useContext(Ctx)!.me!;

const ME = 'crm.me';
const LOCK = 'crm.lock';
const LOCK_AFTER_MS = 60_000;

const askForUnlock = async () => (await LocalAuthentication.authenticateAsync({ promptMessage: 'Unlock Enfinito CRM' })).success;

export function SessionProvider({ children }: PropsWithChildren) {
  const [phase, setPhase] = useState<Phase>('loading');
  const [me, setMe] = useState<Me | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [lockOn, setLockOn] = useState(false);
  const [locked, setLocked] = useState(false);
  const [offline, setOffline] = useState(false);
  const leftAt = useRef(0);

  const adopt = useCallback(async (next: Me) => {
    setMe(next); setPhase('in'); setOffline(false);
    await AsyncStorage.setItem(ME, JSON.stringify(next));
  }, []);

  const reload = useCallback(async () => {
    try { await adopt((await api.get('/api/mobile/bootstrap')).data); } catch (err) {
      if (err instanceof ApiError && err.offline) setOffline(true); else throw err;
    }
  }, [adopt]);

  const leave = useCallback(async (why: string | null) => {
    setMe(null); setPhase('out'); setLocked(false); setLockOn(false); setNotice(why);   // the lock was this person's choice
    forgetPush();
    await Promise.all([dropCache(), AsyncStorage.multiRemove([ME, LOCK])]);
  }, []);

  // Start: show the last known person at once, then check with the server.
  useEffect(() => {
    onSessionEnd((why) => { leave(why); });
    (async () => {
      const [stored, savedMe, lock] = await Promise.all([readSession(), AsyncStorage.getItem(ME), AsyncStorage.getItem(LOCK)]);
      if (lock === '1') { setLockOn(true); if (stored) setLocked(true); }
      if (!stored) { await recallServer(); setPhase('out'); return; }
      setServer(stored.server);
      const known: Me | null = savedMe ? JSON.parse(savedMe) : null;
      if (known) { await restoreCache(known.user.id); setMe(known); setPhase('in'); }
      try { await reload(); } catch { if (!known) { await clearSession(); setPhase('out'); } }
    })();
  }, [leave, reload]);

  // A first start without any connection has nobody to show yet: keep trying.
  useEffect(() => {
    if (phase !== 'loading' || !offline) return;
    const t = setInterval(() => { reload().catch(() => {}); }, 4000);
    return () => clearInterval(t);
  }, [phase, offline, reload]);

  useEffect(() => { if (phase === 'in' && me) startPush(me); }, [phase, me?.user.id]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'background') { leftAt.current = Date.now(); if (me) saveCache(me.user.id); }
      if (s === 'active' && leftAt.current) {
        if (lockOn && phase === 'in' && Date.now() - leftAt.current > LOCK_AFTER_MS) setLocked(true);
        if (phase === 'in') reload().catch(() => {});
        leftAt.current = 0;
      }
    });
    return () => sub.remove();
  }, [me, lockOn, phase, reload]);

  const value = useMemo<Session>(() => ({
    phase, me, notice, locked, lockOn, offline, reload,
    async signIn(id, secret) {
      const next = (await apiSignIn(id, secret)) as Me;
      await dropCache();
      setNotice(null);
      await adopt(next);
    },
    async signOut() { await apiSignOut(); await leave(null); },
    async pickCompany(id) { await chooseCompany(id); queryClient.clear(); await reload(); },
    can(perm) {
      if (!perm) return true;
      const held = me?.permissions ?? [];
      return held.includes('*') || (Array.isArray(perm) ? perm : [perm]).some((p) => held.includes(p));
    },
    async unlock() { const ok = await askForUnlock(); if (ok) setLocked(false); return ok; },
    async setLock(on) {
      if ((await LocalAuthentication.getEnrolledLevelAsync()) === LocalAuthentication.SecurityLevel.NONE) return false;
      if (!(await askForUnlock())) return false;
      setLockOn(on);
      await AsyncStorage.setItem(LOCK, on ? '1' : '0');
      return true;
    },
  }), [phase, me, notice, locked, lockOn, offline, reload, adopt, leave]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

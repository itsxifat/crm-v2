/** Secrets live in the Android keystore (expo-secure-store); nothing else does. */
import * as SecureStore from 'expo-secure-store';

export type StoredSession = { server: string; refreshToken: string; deviceId: string };
const SESSION = 'crm.session';
const INSTALL = 'crm.install';

export async function readSession(): Promise<StoredSession | null> {
  try {
    const raw = await SecureStore.getItemAsync(SESSION);
    return raw ? JSON.parse(raw) : null;
  } catch { return null; }
}
export const writeSession = (s: StoredSession) => SecureStore.setItemAsync(SESSION, JSON.stringify(s));
export const clearSession = () => SecureStore.deleteItemAsync(SESSION);

/** Tells the server this is the same phone signing in again. Random, not tied to hardware. */
export async function installId() {
  let id = await SecureStore.getItemAsync(INSTALL).catch(() => null);
  if (!id) {
    id = Array.from({ length: 4 }, () => Math.random().toString(36).slice(2, 10)).join('');
    await SecureStore.setItemAsync(INSTALL, id);
  }
  return id;
}

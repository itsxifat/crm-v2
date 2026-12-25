/**
 * Every request to the CRM. Holds the short-lived access token in memory and trades the
 * stored refresh token for a new one when needed (one refresh at a time, however many
 * requests are waiting).
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Application from 'expo-application';
import * as Device from 'expo-device';
import { clearSession, installId, readSession, writeSession } from './store';

export const DEFAULT_SERVER = 'https://crm.enfinito.com';
export const APP_VERSION = Application.nativeApplicationVersion ?? '1.0.0';
const USER_AGENT = `EnfinitoCRM-Android/${APP_VERSION}`;
const SERVER = 'crm.server';
const TIMEOUT_MS = 25_000;

export type Rec = Record<string, any>;

export class ApiError extends Error {
  constructor(message: string, readonly status: number, readonly body: Rec = {}) { super(message); }
  get offline() { return this.status === 0; }
}

let server = DEFAULT_SERVER;
let access: { token: string; expiresAt: number } | null = null;
let refreshing: Promise<string> | null = null;
let onSignedOut: (reason: string) => void = () => {};

export const getServer = () => server;
export const setServer = (s: string) => { server = s; AsyncStorage.setItem(SERVER, s).catch(() => {}); };
/** The address chosen last, for a start with nobody signed in. */
export const recallServer = async () => { server = (await AsyncStorage.getItem(SERVER).catch(() => null)) ?? server; };
export const onSessionEnd = (fn: (reason: string) => void) => { onSignedOut = fn; };

export async function deviceInfo() {
  return {
    installId: await installId(),
    name: Device.deviceName ?? ([Device.manufacturer, Device.modelName].filter(Boolean).join(' ') || 'Android phone'),
    platform: 'android', osVersion: Device.osVersion, appVersion: APP_VERSION,
  };
}

async function send(path: string, init: RequestInit & { token?: string | null } = {}) {
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), TIMEOUT_MS);
  try {
    const { token, headers, ...rest } = init;
    return await fetch(server + path, {
      ...rest,
      signal: abort.signal,
      headers: {
        Accept: 'application/json', 'User-Agent': USER_AGENT,
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(headers as Record<string, string>),
      },
    });
  } catch {
    throw new ApiError('No connection to the CRM', 0);
  } finally { clearTimeout(timer); }
}

async function parse(res: Response) {
  const text = await res.text();
  let body: any = {};
  try { body = text ? JSON.parse(text) : {}; } catch { throw new ApiError('The server sent something unexpected', res.status || 500); }
  if (!res.ok) {
    const fields = body?.details?.fieldErrors ? Object.values(body.details.fieldErrors as Record<string, string[]>).flat() : [];
    throw new ApiError(body?.error === 'Validation failed' && fields[0] ? String(fields[0]) : body?.error || `Something went wrong (${res.status})`, res.status, body);
  }
  return body;
}

const json = (body: unknown): RequestInit => ({ method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

type Pair = { accessToken: string; accessExpiresAt: number; refreshToken: string; deviceId?: string };

async function keep(pair: Pair, deviceId: string) {
  // Stored first: if the app dies here, the next start still has the newest token.
  await writeSession({ server, refreshToken: pair.refreshToken, deviceId });
  // The phone's clock may be wrong, so expiry counts from now rather than the server's time.
  access = { token: pair.accessToken, expiresAt: Date.now() + 25 * 60_000 };
}

export async function signIn(identifier: string, secret: { password?: string; otp?: string }) {
  const body = await parse(await send('/api/mobile/auth/login', json({ identifier, ...secret, device: await deviceInfo() })));
  await keep(body.data, body.data.deviceId);
  return body.data.bootstrap as Rec;
}

async function refresh(): Promise<string> {
  const stored = await readSession();
  if (!stored) throw new ApiError('Signed out', 401);
  server = stored.server;
  for (let attempt = 0; ; attempt++) {
    const res = await send('/api/mobile/auth/refresh', json({ refreshToken: stored.refreshToken, device: { appVersion: APP_VERSION, osVersion: Device.osVersion } }));
    if (res.status === 409 && attempt < 2) { await new Promise((r) => setTimeout(r, 400)); continue; }
    if (res.status === 401) {
      access = null;
      await clearSession();
      onSignedOut('Signed out. Sign in again to continue');
      throw new ApiError('Signed out', 401);
    }
    const body = await parse(res);
    await keep(body.data, stored.deviceId);
    return body.data.accessToken;
  }
}

export async function token(force = false) {
  if (!force && access && access.expiresAt > Date.now()) return access.token;
  refreshing ??= refresh().finally(() => { refreshing = null; });
  return refreshing;
}

async function call(path: string, init: RequestInit = {}) {
  const used = await token();
  const res = await send(path, { ...init, token: used });
  if (res.status !== 401) return parse(res);
  // Expired or the session changed on the server: one new token, one more try.
  if (access?.token === used) access = null;
  return parse(await send(path, { ...init, token: await token() }));
}

export const api = {
  get: (path: string) => call(path),
  post: (path: string, body: unknown = {}) => call(path, json(body)),
  patch: (path: string, body: unknown = {}) => call(path, { ...json(body), method: 'PATCH' }),
  put: (path: string, body: unknown = {}) => call(path, { ...json(body), method: 'PUT' }),
  del: (path: string) => call(path, { method: 'DELETE' }),
  form: (path: string, body: FormData) => call(path, { method: 'POST', body }),
  request: (method: string, path: string, body?: unknown) => call(path, body === undefined ? { method } : { ...json(body), method }),
};

/** Drop the session here and on the server (best effort when offline). */
export async function signOut() {
  const stored = await readSession();
  access = null;
  await clearSession();
  if (stored) send('/api/mobile/auth/logout', json({ refreshToken: stored.refreshToken })).catch(() => {});
}

/** For images and the web view, which make their own requests. */
export const authHeaders = async () => ({ Authorization: `Bearer ${await token()}`, 'User-Agent': USER_AGENT });
export const WEB_USER_AGENT = USER_AGENT;
export const fileUrl = (path?: string | null) => (!path ? null : /^https?:/.test(path) ? path : server + path);
export const isOurs = (url: string) => url.startsWith(`${server}/`);

/** A client login works in one company at a time; the choice travels in the token. */
export async function chooseCompany(clientId: string) {
  const body = await api.post('/api/mobile/company', { clientId });
  access = { token: body.data.accessToken, expiresAt: Date.now() + 25 * 60_000 };
}

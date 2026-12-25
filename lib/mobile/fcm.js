/**
 * lib/mobile/fcm.js — Firebase Cloud Messaging (HTTP v1), the transport for pushes.
 * Needs only the service-account JSON (Configuration → Mobile app, stored encrypted):
 * the OAuth token is signed here, so there is no Firebase SDK in the server.
 */
import crypto from 'crypto'

const SCOPE = 'https://www.googleapis.com/auth/firebase.messaging'
const TIMEOUT_MS = 10_000

/** Parse and check a service-account key file. Returns { account } or { error }. */
export function parseServiceAccount(raw) {
  let a
  try { a = JSON.parse(raw) } catch { return { error: 'That is not the JSON key file. Paste the whole file from Firebase.' } }
  if (a?.type !== 'service_account' || !a.project_id || !a.client_email || !a.private_key) {
    return { error: 'This JSON is not a service account key (Firebase → Project settings → Service accounts → Generate new private key).' }
  }
  try { crypto.createPrivateKey(a.private_key) } catch { return { error: 'The private key in this file cannot be read. Download a new key.' } }
  return { account: { project_id: a.project_id, client_email: a.client_email, private_key: a.private_key, token_uri: a.token_uri } }
}

// Google's own endpoint, whatever the pasted file says: the signed assertion goes nowhere else.
const TOKEN_URI = process.env.FCM_TOKEN_URI || 'https://oauth2.googleapis.com/token'
const FCM_BASE  = process.env.FCM_BASE_URL  || 'https://fcm.googleapis.com'

const b64 = (v) => Buffer.from(typeof v === 'string' ? v : JSON.stringify(v)).toString('base64url')
let _token = null   // { key, value, expiresAt }

export async function accessToken(account) {
  const key = crypto.createHash('sha256').update(account.private_key).digest('hex')
  if (_token?.key === key && _token.expiresAt > Date.now() + 60_000) return _token.value

  const iat = Math.floor(Date.now() / 1000)
  const unsigned = `${b64({ alg: 'RS256', typ: 'JWT' })}.${b64({
    iss: account.client_email, scope: SCOPE, aud: TOKEN_URI, iat, exp: iat + 3600,
  })}`
  const signature = crypto.createSign('RSA-SHA256').update(unsigned).sign(account.private_key, 'base64url')
  const res = await fetch(TOKEN_URI, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${unsigned}.${signature}` }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  })
  const json = await res.json().catch(() => ({}))
  if (!res.ok || !json.access_token) {
    throw new Error(`Google refused the service account: ${json.error_description || json.error || res.status}`)
  }
  _token = { key, value: json.access_token, expiresAt: Date.now() + (Number(json.expires_in) || 3600) * 1000 }
  return _token.value
}

/**
 * Send one push. Data-only on purpose: the app draws it (channel, icon, colour) in every
 * state, foreground included. Returns { ok } | { ok:false, gone, retry, error } — `gone`
 * means the token is dead (app removed or data cleared) and must be forgotten.
 */
export async function sendToToken(account, token, { title, body, data = {}, channel = 'other', silent = false }) {
  const message = {
    token,
    android: { priority: silent ? 'NORMAL' : 'HIGH', ttl: '86400s' },
    data: {
      channelId: silent ? 'quiet' : channel,
      title:     String(title ?? '').slice(0, 200),
      message:   String(body ?? '').slice(0, 1000),
      body:      JSON.stringify(data),
      color:     '#2157E0',
    },
  }
  try {
    const res = await fetch(`${FCM_BASE}/v1/projects/${encodeURIComponent(account.project_id)}/messages:send`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${await accessToken(account)}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ message }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    })
    if (res.ok) return { ok: true }
    const err = (await res.json().catch(() => ({})))?.error ?? {}
    const code = err.details?.find(d => d.errorCode)?.errorCode ?? err.status
    if (res.status === 401) _token = null
    return {
      ok: false,
      gone:  code === 'UNREGISTERED' || res.status === 404 || code === 'SENDER_ID_MISMATCH',
      retry: res.status === 401 || res.status === 429 || res.status >= 500,
      error: err.message || `FCM ${res.status}`,
    }
  } catch (err) {
    return { ok: false, gone: false, retry: true, error: err?.message || 'FCM unreachable' }
  }
}

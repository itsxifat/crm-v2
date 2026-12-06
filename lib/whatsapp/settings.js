/**
 * lib/whatsapp/settings.js — SERVER-ONLY. The CRM's own WhatsApp Business number on
 * Meta's Cloud API (Configuration → WhatsApp): the connection, which messages go out
 * on their own, the reminder schedule and the payment details shared with clients.
 *
 * Stored as JSON in Setting `whatsapp_meta`. The access token and the app secret are
 * sealed with lib/encryption (ENCRYPTION_MASTER_KEY is needed to save them) and only
 * ever returned masked. Every WhatsApp message goes through this number; the old
 * Enfinito Cloud accounts (Setting `whatsapp_accounts`) are no longer read.
 *
 * The Graph API address is not a setting: production always talks to
 * graph.facebook.com; WHATSAPP_GRAPH_URL points development at a local stand-in.
 */
import crypto from 'node:crypto'
import connectDB from '@/lib/mongodb'
import { Setting } from '@/models'
import { encrypt, decrypt } from '@/lib/encryption'

export const SETTINGS_KEY = 'whatsapp_meta'
export const SECRET_MASK = '••••••••'
export const DEFAULT_API_VERSION = 'v26.0'

// As in the template pack (Part 7): 3 days before the due date, then the day after it
// and every 7 days while unpaid. Capped, so long-forgotten invoices are not chased forever.
export const REMINDER_DEFAULTS = {
  enabled:      true,
  daysBefore:   3,     // one reminder this many days before the due date (0 = none)
  onDueDate:    false, // one on the due date too
  overdueEvery: 7,     // overdue: the day after the due date, then every N days (0 = only that one)
  overdueMax:   4,     // at most this many overdue reminders (0 = none)
  hour:         10,    // not before this hour, Dhaka time
}

export const DEFAULTS = {
  enabled:       false,
  phoneNumberId: '',
  wabaId:        '',
  accessToken:   '',   // System User token: whatsapp_business_messaging + whatsapp_business_management
  appSecret:     '',   // Meta app → App settings → Basic: signs the webhook (X-Hub-Signature-256)
  verifyToken:   '',   // made here; pasted into the app's webhook settings
  apiVersion:    DEFAULT_API_VERSION,
  templatePrefix: 'enf',     // brand prefix of the template pack: enf_svc_invoice, enf_portal_invite…
  language:      'en',
  // What goes out on its own once the matching template is approved.
  auto: {
    invoiceOnIssue:  true,  // the invoice, when it is issued (draft → sent)
    quotationOnSend: true,  // the quotation, when it is marked sent
    paymentReceived: true,  // "payment received" / "payment successful" after each payment
    invoicePaid:     true,  // the paid invoice, when the last payment lands
    clientPortal:    true,  // portal invite (activation link) and "portal active"
    team:            true,  // onboarding invites, new staff accounts, profile reviews and approvals, partner invites
    products:        true,  // Envo / NCOM bills: the bill, a reminder before its due date, each payment
  },
  reminders: REMINDER_DEFAULTS,
  // The bank lines of the invoice / reminder / payment-details templates, and the
  // invoice page clients open. Changing them means submitting those templates again.
  paymentDetails: {
    accountIds: [],   // MoneyAccount ids: banks and mobile wallets, in this order
    note:       '',   // shown on the invoice page under the accounts
  },
}

const SECRETS = ['accessToken', 'appSecret']

const TTL_MS = 10_000
const G = globalThis
const cache = G.__waSettingsCache ?? (G.__waSettingsCache = { value: null, at: 0 })

export function invalidateWhatsAppSettings() {
  cache.value = null
  cache.at = 0
}

const clampInt = (v, min, max, fallback) => {
  const n = Math.round(Number(v))
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback
}

/** Saved values over the defaults, nested objects merged, numbers kept in range. */
function normalise(saved = {}) {
  const v = { ...DEFAULTS, ...saved }
  v.auto = { ...DEFAULTS.auto, ...(saved.auto ?? {}) }
  const r = { ...REMINDER_DEFAULTS, ...(saved.reminders ?? {}) }
  v.reminders = {
    enabled:      !!r.enabled,
    daysBefore:   clampInt(r.daysBefore, 0, 30, REMINDER_DEFAULTS.daysBefore),
    onDueDate:    !!r.onDueDate,
    overdueEvery: clampInt(r.overdueEvery, 0, 30, REMINDER_DEFAULTS.overdueEvery),
    overdueMax:   clampInt(r.overdueMax, 0, 10, REMINDER_DEFAULTS.overdueMax),
    hour:         clampInt(r.hour, 0, 23, REMINDER_DEFAULTS.hour),
  }
  const pd = saved.paymentDetails ?? {}
  v.paymentDetails = {
    accountIds: Array.isArray(pd.accountIds) ? pd.accountIds.map(String).filter(id => /^[a-f0-9]{24}$/i.test(id)).slice(0, 10) : [],
    note:       String(pd.note ?? '').replace(/\s+/g, ' ').trim().slice(0, 300),
  }
  // Brand prefix only (enf). Saved before the account templates existed it read enf_svc.
  const prefix = String(v.templatePrefix ?? '').replace(/_+$/, '').replace(/_svc$/, '')
  v.templatePrefix = /^[a-z][a-z0-9_]{0,40}$/.test(prefix) ? prefix : DEFAULTS.templatePrefix
  v.language = /^[a-z]{2}(_[A-Z]{2})?$/.test(String(v.language ?? '')) ? v.language : DEFAULTS.language
  v.apiVersion = /^v\d{2}\.\d$/.test(String(v.apiVersion ?? '')) ? v.apiVersion : DEFAULT_API_VERSION
  v.phoneNumberId = String(v.phoneNumberId ?? '').trim()
  v.wabaId = String(v.wabaId ?? '').trim()
  return v
}

export async function getWhatsAppSettings() {
  if (cache.value && Date.now() - cache.at < TTL_MS) return cache.value
  await connectDB()
  const row = await Setting.findOne({ key: SETTINGS_KEY }).lean()
  let saved = {}
  try { saved = row?.value ? JSON.parse(row.value) : {} } catch { saved = {} }
  const value = normalise(saved)
  for (const f of SECRETS) value[f] = value[f] ? decrypt(value[f], 'settings', `${SETTINGS_KEY}.${f}`) : ''
  // A verify token is made once and kept, so the webhook settings in Meta stay valid.
  if (!value.verifyToken) {
    value.verifyToken = crypto.randomBytes(18).toString('base64url')
    const stored = { ...saved, verifyToken: value.verifyToken }
    await Setting.findOneAndUpdate(
      { key: SETTINGS_KEY },
      { key: SETTINGS_KEY, value: JSON.stringify(stored), group: 'whatsapp' },
      { upsert: true },
    )
  }
  cache.value = value
  cache.at = Date.now()
  return value
}

/**
 * Save a patch (admin screen). Secrets: SECRET_MASK keeps the saved one, '' removes it.
 * `regenerateVerifyToken: true` makes a new verify token.
 */
export async function saveWhatsAppSettings(patch = {}) {
  await connectDB()
  const row = await Setting.findOne({ key: SETTINGS_KEY }).lean()
  let stored = {}
  try { stored = row?.value ? JSON.parse(row.value) : {} } catch { stored = {} }
  const next = { ...stored }
  for (const [k, v] of Object.entries(patch ?? {})) {
    if (v === undefined) continue
    if (SECRETS.includes(k)) {
      if (v === SECRET_MASK) continue
      next[k] = v ? encrypt(String(v).trim(), 'settings', `${SETTINGS_KEY}.${k}`) : ''
    } else if (k === 'auto' || k === 'reminders' || k === 'paymentDetails') {
      next[k] = { ...(stored[k] ?? {}), ...(v ?? {}) }
    } else if (k in DEFAULTS && k !== 'verifyToken') {
      next[k] = typeof DEFAULTS[k] === 'boolean' ? !!v : v
    }
  }
  if (patch.regenerateVerifyToken) next.verifyToken = crypto.randomBytes(18).toString('base64url')
  // Store only what normalise() keeps (secrets stay sealed).
  const clean = normalise(next)
  for (const f of SECRETS) clean[f] = next[f] ?? ''
  clean.verifyToken = next.verifyToken ?? ''
  await Setting.findOneAndUpdate(
    { key: SETTINGS_KEY },
    { key: SETTINGS_KEY, value: JSON.stringify(clean), group: 'whatsapp' },
    { upsert: true },
  )
  invalidateWhatsAppSettings()
  return getWhatsAppSettings()
}

/** Has what sending needs (on, number id, token). */
export function whatsAppConnected(s) {
  return !!(s?.phoneNumberId && s?.accessToken)
}

/** Connected and switched on. */
export function whatsAppReady(s) {
  return !!(s?.enabled && whatsAppConnected(s))
}

function hint(secret) {
  if (!secret) return null
  const v = String(secret)
  return `${v.slice(0, 4)}…${v.slice(-4)}`
}

/** Settings for the admin screen: secrets masked, with a short hint. */
export function maskWhatsAppSettings(s) {
  return {
    enabled:        !!s.enabled,
    phoneNumberId:  s.phoneNumberId,
    wabaId:         s.wabaId,
    accessToken:    s.accessToken ? SECRET_MASK : '',
    accessTokenHint: hint(s.accessToken),
    appSecret:      s.appSecret ? SECRET_MASK : '',
    appSecretHint:  hint(s.appSecret),
    verifyToken:    s.verifyToken,
    apiVersion:     s.apiVersion,
    templatePrefix: s.templatePrefix,
    language:       s.language,
    auto:           { ...s.auto },
    reminders:      { ...s.reminders },
    paymentDetails: { accountIds: [...s.paymentDetails.accountIds], note: s.paymentDetails.note },
  }
}

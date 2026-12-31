/**
 * lib/whatsapp/graph.js — SERVER-ONLY. The few calls the CRM makes to Meta's Graph API
 * for the WhatsApp Cloud API: send a template, read the phone number, list / create /
 * edit message templates, and check a webhook's signature.
 *
 * Errors come back as GraphError with Meta's code (e.g. 131026 not on WhatsApp,
 * 132001 template missing, 190 token expired) and whether trying again could help.
 */
import crypto from 'node:crypto'

export function graphBase() {
  return (process.env.WHATSAPP_GRAPH_URL || 'https://graph.facebook.com').trim().replace(/\/+$/, '')
}

export class GraphError extends Error {
  constructor(message, { code = null, subcode = null, status = null, details = null, retryable = false } = {}) {
    super(message)
    this.name = 'GraphError'
    this.code = code
    this.subcode = subcode
    this.status = status
    this.details = details
    this.retryable = retryable
  }
}

// Meta codes worth another try later: throughput / pair rate limits, temporary errors.
const RETRYABLE_CODES = new Set([1, 2, 4, 17, 341, 80007, 130429, 131000, 131016, 131056, 133004])

// Plain-language versions of the errors staff are most likely to meet.
const FRIENDLY = {
  190:    'The access token was refused (expired or revoked). Make a new System User token and save it in Configuration → WhatsApp.',
  10:     'The token lacks permission for this WhatsApp Business account (it needs whatsapp_business_messaging and whatsapp_business_management).',
  200:    'The token lacks permission for this WhatsApp Business account (it needs whatsapp_business_messaging and whatsapp_business_management).',
  100:    null, // generic "invalid parameter": Meta's own text says which
  131026: 'This number is not on WhatsApp, or cannot receive messages from businesses.',
  131030: 'This number is not on the test number’s allowed list. Add it in Meta (WhatsApp → API Setup → To), or use the business’s real number.',
  131047: 'More than 24 hours since the client last wrote: only approved templates can be sent.',
  131049: 'Meta did not deliver this message to keep the client’s experience healthy. Try again later.',
  131050: 'The client has stopped receiving messages from businesses on WhatsApp.',
  131051: 'This message type is not supported.',
  131053: 'The attachment could not be uploaded.',
  132000: 'The template’s values do not match the template (number of {{…}}). Submit the CRM’s templates again.',
  132001: 'The template does not exist in this language (or is not approved yet). Check Configuration → WhatsApp → Message templates.',
  132005: 'The message is too long once the values are filled in.',
  132007: 'The template text breaks WhatsApp’s formatting rules.',
  132012: 'The template’s values have the wrong format.',
  132015: 'The template is paused by Meta because of low quality.',
  132016: 'The template is disabled by Meta.',
  132018: 'A value in the message has a line break or tab, which WhatsApp does not allow.',
  133010: 'The phone number is not registered on the Cloud API yet (WhatsApp → API Setup → register).',
  368:    'The WhatsApp Business account is restricted by Meta for policy violations.',
  131031: 'The WhatsApp Business account is locked by Meta.',
  130429: 'Meta’s rate limit was reached. It is tried again shortly.',
  131056: 'Too many messages to this number in a short time. It is tried again shortly.',
}

export function friendlyGraphError(err) {
  if (!err) return 'Unknown error'
  const known = err.code != null ? FRIENDLY[Number(err.code)] : null
  return known || err.details || err.message || 'Unknown error'
}

/** `body` is sent as JSON; `raw` (FormData, bytes) as it is, with `headers`. */
async function graph(settings, method, path, { body = null, raw = null, headers = {}, query = null, timeoutMs = 20_000 } = {}) {
  const version = settings.apiVersion || 'v26.0'
  const url = new URL(`${graphBase()}/${version}/${String(path).replace(/^\/+/, '')}`)
  if (query) for (const [k, v] of Object.entries(query)) if (v !== undefined && v !== null) url.searchParams.set(k, String(v))
  let res
  try {
    res = await fetch(url, {
      method,
      headers: {
        Authorization: `Bearer ${settings.accessToken}`,
        ...(body ? { 'Content-Type': 'application/json' } : {}),
        ...headers,
      },
      body: raw ?? (body ? JSON.stringify(body) : undefined),
      signal: AbortSignal.timeout(timeoutMs),
      cache: 'no-store',
    })
  } catch (err) {
    throw new GraphError(`Could not reach Meta: ${err?.name === 'TimeoutError' ? 'timed out' : (err?.message || 'network error')}`, { retryable: true })
  }
  const text = await res.text()
  let data = null
  try { data = text ? JSON.parse(text) : null } catch { data = null }
  if (!res.ok || data?.error) {
    const e = data?.error ?? {}
    const code = e.code ?? null
    throw new GraphError(e.message || `Meta answered ${res.status}`, {
      code,
      subcode: e.error_subcode ?? null,
      status: res.status,
      details: e.error_data?.details || e.error_user_msg || null,
      retryable: res.status >= 500 || res.status === 429 || RETRYABLE_CODES.has(Number(code)) || !!e.is_transient,
    })
  }
  return data
}

/**
 * Template message: body values (positional) and the URL buttons' suffixes —
 * `button` for the first ({{1}} of its address), `payButton` for the second (Pay Online).
 * `headerImage`: the media id (uploadMedia) of the picture above the text, for a template with an image header.
 */
export async function sendTemplate(settings, { to, name, language, params = [], button = null, payButton = null, headerImage = null }) {
  const components = []
  if (headerImage) components.push({ type: 'header', parameters: [{ type: 'image', image: { id: String(headerImage) } }] })
  if (params.length) components.push({ type: 'body', parameters: params.map(text => ({ type: 'text', text: String(text) })) })
  if (button) components.push({ type: 'button', sub_type: 'url', index: '0', parameters: [{ type: 'text', text: String(button) }] })
  if (payButton) components.push({ type: 'button', sub_type: 'url', index: '1', parameters: [{ type: 'text', text: String(payButton) }] })
  const data = await graph(settings, 'POST', `${settings.phoneNumberId}/messages`, {
    body: {
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      to,
      type: 'template',
      template: { name, language: { code: language }, ...(components.length ? { components } : {}) },
    },
  })
  const wamid = data?.messages?.[0]?.id
  if (!wamid) throw new GraphError('Meta accepted the request but returned no message id', { retryable: false })
  return { wamid, waId: data?.contacts?.[0]?.wa_id ?? null }
}

/** Free-form text: only delivered within 24 hours of the client's last message. */
export async function sendText(settings, { to, body }) {
  const data = await graph(settings, 'POST', `${settings.phoneNumberId}/messages`, {
    body: { messaging_product: 'whatsapp', recipient_type: 'individual', to, type: 'text', text: { body: String(body).slice(0, 4096), preview_url: false } },
  })
  return { wamid: data?.messages?.[0]?.id ?? null }
}

/**
 * Upload a picture to send: the media id works for messages from this number, for 30 days.
 * JPEG or PNG, up to 5 MB.
 */
export async function uploadMedia(settings, { bytes, mime, filename }) {
  const form = new FormData()
  form.set('messaging_product', 'whatsapp')
  form.set('type', mime)
  form.set('file', new Blob([bytes], { type: mime }), filename)
  const data = await graph(settings, 'POST', `${settings.phoneNumberId}/media`, { raw: form, timeoutMs: 60_000 })
  if (!data?.id) throw new GraphError('Meta took the picture but returned no media id')
  return data.id
}

/**
 * The sample picture a template with an image header is submitted with (Resumable Upload
 * API, on the token's own app). Returns the handle for example.header_handle; it cannot
 * be used to send, nor a media id here.
 */
export async function uploadTemplateSample(settings, { bytes, mime, filename }) {
  const app = await graph(settings, 'GET', 'app', { query: { fields: 'id' } })
  const session = await graph(settings, 'POST', `${app.id}/uploads`, { query: { file_name: filename, file_length: bytes.length, file_type: mime } })
  if (!session?.id) throw new GraphError('Meta did not start the picture upload')
  const data = await graph(settings, 'POST', session.id, {
    raw: bytes, headers: { Authorization: `OAuth ${settings.accessToken}`, file_offset: '0', 'Content-Type': 'application/octet-stream' }, timeoutMs: 60_000,
  })
  if (!data?.h) throw new GraphError('Meta took the sample picture but returned no handle')
  return data.h
}

export async function getPhoneNumber(settings) {
  return graph(settings, 'GET', settings.phoneNumberId, {
    query: { fields: 'display_phone_number,verified_name,quality_rating,code_verification_status,name_status,platform_type,throughput' },
  })
}

/** Every template of the WhatsApp Business account (follows paging, up to 1,000). */
export async function listTemplates(settings) {
  const out = []
  let after = null
  for (let page = 0; page < 10; page++) {
    const data = await graph(settings, 'GET', `${settings.wabaId}/message_templates`, {
      query: { fields: 'id,name,status,language,category,components,rejected_reason,quality_score', limit: 100, ...(after ? { after } : {}) },
    })
    out.push(...(data?.data ?? []))
    after = data?.paging?.cursors?.after
    if (!data?.paging?.next || !after) break
  }
  return out
}

export async function createTemplate(settings, definition) {
  return graph(settings, 'POST', `${settings.wabaId}/message_templates`, { body: definition })
}

/** Edit an existing template's components (Meta allows this a few times a day / month). */
export async function editTemplate(settings, templateId, { category, components }) {
  return graph(settings, 'POST', String(templateId), { body: { ...(category ? { category } : {}), components } })
}

/** X-Hub-Signature-256: "sha256=" + HMAC-SHA256(app secret, raw body). */
export function validSignature(rawBody, header, appSecret) {
  if (!appSecret || !header) return false
  const m = /^sha256=([a-f0-9]{64})$/i.exec(String(header).trim())
  if (!m) return false
  const expected = crypto.createHmac('sha256', appSecret).update(rawBody).digest()
  const given = Buffer.from(m[1], 'hex')
  return given.length === expected.length && crypto.timingSafeEqual(given, expected)
}

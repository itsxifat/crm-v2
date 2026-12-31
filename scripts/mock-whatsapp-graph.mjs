// Stand-in for Meta's Graph API (WhatsApp Cloud API) for local tests of the CRM's WhatsApp
// (docs/whatsapp.md). Never used in production.
//
//   node scripts/mock-whatsapp-graph.mjs   PORT=4399 TOKEN=EAAtesttoken APP_SECRET=… WEBHOOK=http://localhost:3100/api/webhooks/whatsapp
//   CRM: WHATSAPP_GRAPH_URL=http://127.0.0.1:4399, then in Configuration → WhatsApp: phone number ID 1065403522429,
//   WhatsApp Business account ID 1022901293403, the token and app secret above.
//
// Checks what Meta checks (token, template rules on submit, approved template + number of values +
// no line breaks on send), approves templates after APPROVE_MS, and posts signed sent / delivered /
// read webhooks back. Numbers: 01300000000 is "not on WhatsApp" (131026), 01400000000 hits the rate
// limit (130429), 01500000000 fails after sending (131050).
// Test hooks: GET /<version>/_sent (what was sent), POST /<version>/_reply { from, name, text, quote }.
import http from 'node:http'
import crypto from 'node:crypto'

const PORT = Number(process.env.PORT || 4399)
const TOKEN = process.env.TOKEN || 'EAAtesttoken'
const APP_SECRET = process.env.APP_SECRET || 'appsecret0123456789abcdef01234567'
const WEBHOOK = process.env.WEBHOOK || 'http://localhost:3100/api/webhooks/whatsapp'
const PHONE_ID = '1065403522429'
const WABA = '1022901293403'
const APPROVE_MS = Number(process.env.APPROVE_MS || 1500)

const templates = new Map()   // id → template
const sent = []               // every accepted message
const media = new Set()       // uploaded pictures (media ids)
const handles = new Set()     // uploaded template samples (header handles)
const APP_ID = '2479900000000'
let seq = 1

const err = (res, status, code, message, details) => {
  res.writeHead(status, { 'Content-Type': 'application/json' })
  res.end(JSON.stringify({ error: { message, type: 'OAuthException', code, error_data: details ? { messaging_product: 'whatsapp', details } : undefined, fbtrace_id: 'mock' } }))
}
const ok = (res, body) => { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(body)) }

async function webhook(value, field = 'messages') {
  const body = JSON.stringify({ object: 'whatsapp_business_account', entry: [{ id: WABA, changes: [{ field, value }] }] })
  const sig = 'sha256=' + crypto.createHmac('sha256', APP_SECRET).update(body).digest('hex')
  try {
    const r = await fetch(WEBHOOK, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Hub-Signature-256': sig, 'User-Agent': 'facebookexternalua' }, body })
    console.log(`[mock] webhook ${field} → ${r.status} ${await r.text()}`)
  } catch (e) { console.log('[mock] webhook failed', e.message) }
}

function validateTemplateDef(t) {
  const problems = []
  if (!/^[a-z0-9_]{1,512}$/.test(t.name ?? '')) problems.push('bad name')
  if (!['UTILITY', 'MARKETING', 'AUTHENTICATION'].includes(t.category)) problems.push('bad category')
  const body = (t.components ?? []).find(c => c.type === 'BODY')
  if (!body?.text) problems.push('no body')
  else {
    const text = body.text
    if (text.length > 1024) problems.push('body > 1024')
    if (/^\s*\{\{\d+\}\}/.test(text) || /\{\{\d+\}\}\s*$/.test(text)) problems.push('variable at start/end')
    if (/\{\{\d+\}\}\s*\{\{\d+\}\}/.test(text)) problems.push('adjacent variables')
    const nums = [...text.matchAll(/\{\{(\d+)\}\}/g)].map(m => Number(m[1]))
    const uniq = [...new Set(nums)]
    if (uniq.some((n, i) => n !== i + 1)) problems.push('variables not in order')
    const ex = body.example?.body_text?.[0] ?? []
    if (uniq.length && ex.length !== uniq.length) problems.push(`example count ${ex.length} != ${uniq.length}`)
    if (/\n\n\n/.test(text)) problems.push('3+ newlines')
  }
  const header = (t.components ?? []).find(c => c.type === 'HEADER')
  if (header?.format === 'IMAGE' && !handles.has(header.example?.header_handle?.[0])) problems.push('image header without an uploaded sample')
  const buttons = (t.components ?? []).find(c => c.type === 'BUTTONS')
  for (const b of buttons?.buttons ?? []) {
    if ((b.text ?? '').length > 25) problems.push('button text > 25')
    if (b.type === 'URL' && /\{\{1\}\}/.test(b.url) && !b.example?.[0]) problems.push('url example missing')
    if (b.type === 'URL' && /\{\{1\}\}/.test(b.url) && !b.url.endsWith('{{1}}')) problems.push('url var not at end')
  }
  return problems
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`)
  const parts = url.pathname.split('/').filter(Boolean)  // [version, ...]
  const chunks = []
  for await (const c of req) chunks.push(c)
  const raw = Buffer.concat(chunks)
  const isJson = /json/.test(req.headers['content-type'] ?? '')
  const body = raw.length && isJson ? JSON.parse(raw.toString('utf8')) : null
  console.log(`[mock] ${req.method} ${url.pathname}${url.search}`)
  if (!/^v\d{2}\.\d$/.test(parts[0] ?? '')) return err(res, 400, 2635, 'Unknown version')
  // Resumable upload of a template's sample picture: the bytes go with "OAuth <token>".
  if (req.method === 'POST' && parts[1]?.startsWith('upload:')) {
    if (req.headers.authorization !== `OAuth ${TOKEN}` || req.headers.file_offset !== '0' || !raw.length) return err(res, 400, 100, 'Invalid parameter', 'upload')
    const h = `4::${crypto.randomBytes(12).toString('base64url')}`
    handles.add(h)
    return ok(res, { h })
  }
  if (req.headers.authorization !== `Bearer ${TOKEN}`) return err(res, 401, 190, 'Invalid OAuth access token - Cannot parse access token')
  const [, a, b] = parts

  if (req.method === 'GET' && a === PHONE_ID && !b) {
    return ok(res, { display_phone_number: '+880 1711-000000', verified_name: 'Enfinito', quality_rating: 'GREEN', code_verification_status: 'VERIFIED', name_status: 'APPROVED', platform_type: 'CLOUD_API', id: PHONE_ID })
  }
  if (req.method === 'GET' && a === 'app') return ok(res, { id: APP_ID })
  if (req.method === 'POST' && a === APP_ID && b === 'uploads') {
    if (!Number(url.searchParams.get('file_length')) || !/^image\/(png|jpeg)$/.test(url.searchParams.get('file_type') ?? '')) return err(res, 400, 100, 'Invalid parameter', 'file_type / file_length')
    return ok(res, { id: `upload:${crypto.randomBytes(8).toString('hex')}?sig=mock` })
  }
  if (req.method === 'POST' && a === PHONE_ID && b === 'media') {
    const text = raw.toString('latin1')
    if (!/multipart\/form-data/.test(req.headers['content-type'] ?? '') || !text.includes('messaging_product') || !/filename="[^"]+"/.test(text)) return err(res, 400, 100, 'Invalid parameter', 'media upload')
    const id = String(7000000 + media.size)
    media.add(id)
    return ok(res, { id })
  }
  if (a === WABA && b === 'message_templates') {
    if (req.method === 'GET') return ok(res, { data: [...templates.values()], paging: { cursors: { before: 'x', after: 'y' } } })
    if (req.method === 'POST') {
      const problems = validateTemplateDef(body)
      if (problems.length) return err(res, 400, 100, 'Invalid parameter', problems.join('; '))
      if ([...templates.values()].some(t => t.name === body.name && t.language === body.language)) return err(res, 400, 100, 'Invalid parameter', 'Content in this language already exists')
      const id = String(9000000 + seq++)
      const t = { id, name: body.name, language: body.language, category: body.category, components: body.components, status: 'PENDING' }
      templates.set(id, t)
      setTimeout(() => {
        t.status = /reject/.test(t.name) ? 'REJECTED' : 'APPROVED'
        webhook({ event: t.status, message_template_id: Number(id), message_template_name: t.name, message_template_language: t.language, reason: 'NONE' }, 'message_template_status_update')
      }, APPROVE_MS)
      return ok(res, { id, status: 'PENDING', category: body.category })
    }
  }
  if (req.method === 'POST' && a && templates.has(a) && !b) {
    const t = templates.get(a)
    const problems = validateTemplateDef({ ...t, components: body.components })
    if (problems.length) return err(res, 400, 100, 'Invalid parameter', problems.join('; '))
    t.components = body.components
    t.status = 'PENDING'
    setTimeout(() => { t.status = 'APPROVED' }, APPROVE_MS)
    return ok(res, { success: true })
  }
  if (req.method === 'POST' && a === PHONE_ID && b === 'messages') {
    if (body?.messaging_product !== 'whatsapp') return err(res, 400, 100, 'Invalid parameter', 'messaging_product')
    const to = String(body.to ?? '')
    if (!/^\d{8,15}$/.test(to)) return err(res, 400, 100, 'Invalid parameter', 'to')
    if (to === '8801300000000') return err(res, 400, 131026, 'Message undeliverable', 'Recipient not on WhatsApp')
    if (to === '8801400000000') return err(res, 429, 130429, 'Rate limit hit', 'Cloud API message throughput has been reached')
    if (body.type === 'template') {
      const { name, language, components = [] } = body.template ?? {}
      if (name === 'hello_world' && language?.code === 'en_US') {
        // Meta's sample template
      } else {
        const t = [...templates.values()].find(x => x.name === name && x.language === language?.code)
        if (!t || t.status !== 'APPROVED') return err(res, 404, 132001, 'Template name does not exist in the translation', `template name (${name}) does not exist in ${language?.code}`)
        const want = [...new Set([...t.components.find(c => c.type === 'BODY').text.matchAll(/\{\{(\d+)\}\}/g)].map(m => m[1]))].length
        const bodyParams = components.find(c => c.type === 'body')?.parameters ?? []
        if (bodyParams.length !== want) return err(res, 400, 132000, 'Number of parameters does not match the expected number of params', `body: number of localizable_params (${bodyParams.length}) does not match the expected number of params (${want})`)
        for (const p of bodyParams) {
          if (p.type !== 'text' || !p.text) return err(res, 400, 131008, 'Required parameter is missing', 'empty text')
          if (/[\n\t]| {5,}/.test(p.text)) return err(res, 400, 132018, 'There was an issue with the parameters in your template.', 'Param text cannot have new-line/tab characters or more than 4 consecutive spaces')
        }
        const head = components.find(c => c.type === 'header')?.parameters?.[0]
        if (t.components.some(c => c.type === 'HEADER' && c.format === 'IMAGE') && !media.has(head?.image?.id)) return err(res, 400, 132012, 'Parameter format does not match format in the created template', 'header: Format mismatch, expected IMAGE, received UNKNOWN')
        // Each URL button with {{1}} needs its suffix, matched by the button's index.
        const tplButtons = t.components.find(c => c.type === 'BUTTONS')?.buttons ?? []
        const sentButtons = components.filter(c => c.type === 'button')
        for (const [i, x] of tplButtons.entries()) {
          if (x.type !== 'URL' || !x.url.includes('{{1}}')) continue
          if (!sentButtons.find(c => String(c.index) === String(i))?.parameters?.[0]?.text) return err(res, 400, 131008, 'Required parameter is missing', `button ${i} url parameter`)
        }
        for (const c of sentButtons) {
          const x = tplButtons[Number(c.index)]
          if (!x || x.type !== 'URL' || !x.url.includes('{{1}}')) return err(res, 400, 132000, 'Number of parameters does not match', `button ${c.index}: template has no url button there`)
        }
      }
    } else if (body.type !== 'text') return err(res, 400, 100, 'Invalid parameter', 'type')
    const wamid = `wamid.HBgN${crypto.randomBytes(12).toString('hex').toUpperCase()}`
    sent.push({ wamid, to, body, at: new Date().toISOString() })
    const ts = () => String(Math.floor(Date.now() / 1000))
    const meta = { display_phone_number: '8801711000000', phone_number_id: PHONE_ID }
    setTimeout(() => webhook({ messaging_product: 'whatsapp', metadata: meta, statuses: [{ id: wamid, status: 'sent', timestamp: ts(), recipient_id: to }] }), 400)
    setTimeout(() => webhook({ messaging_product: 'whatsapp', metadata: meta, statuses: [{ id: wamid, status: 'delivered', timestamp: ts(), recipient_id: to }] }), 900)
    if (to !== '8801500000000') setTimeout(() => webhook({ messaging_product: 'whatsapp', metadata: meta, statuses: [{ id: wamid, status: 'read', timestamp: ts(), recipient_id: to }] }), 1500)
    else setTimeout(() => webhook({ messaging_product: 'whatsapp', metadata: meta, statuses: [{ id: wamid, status: 'failed', timestamp: ts(), recipient_id: to, errors: [{ code: 131050, title: 'User stopped marketing', message: 'stopped' }] }] }), 1500)
    return ok(res, { messaging_product: 'whatsapp', contacts: [{ input: to, wa_id: to }], messages: [{ id: wamid, message_status: 'accepted' }] })
  }
  // Test hooks (not Meta's): what was sent; simulate a client reply.
  if (req.method === 'GET' && a === '_sent') return ok(res, sent)
  if (req.method === 'POST' && a === '_reply') {
    const last = sent.filter(s => s.to === body.from).at(-1)
    await webhook({
      messaging_product: 'whatsapp', metadata: { display_phone_number: '8801711000000', phone_number_id: PHONE_ID },
      contacts: [{ profile: { name: body.name || 'Client' }, wa_id: body.from }],
      messages: [{ from: body.from, id: `wamid.IN${crypto.randomBytes(8).toString('hex')}`, timestamp: String(Math.floor(Date.now() / 1000)), type: 'text', text: { body: body.text }, ...(last && body.quote ? { context: { from: '8801711000000', id: last.wamid } } : {}) }],
    })
    return ok(res, { ok: true })
  }
  return err(res, 404, 100, `Unsupported ${req.method} ${url.pathname}`)
})
server.listen(PORT, '127.0.0.1', () => console.log(`[mock] Graph API on :${PORT} (phone ${PHONE_ID}, WABA ${WABA})`))

/**
 * lib/whatsapp/outbox.js — SERVER-ONLY. Every WhatsApp message the CRM sends is a
 * WhatsAppMessage row first: written QUEUED, then sent at once; when Meta is busy or
 * unreachable it stays QUEUED and the worker (lib/whatsapp/worker.js) tries again.
 * Meta's webhook then moves it to DELIVERED / READ / FAILED, and clients' replies
 * are kept as INBOUND rows.
 *
 * Also: which of the CRM's templates are approved (asked of Meta, cached briefly).
 */
import path from 'node:path'
import { readFile } from 'node:fs/promises'
import connectDB from '@/lib/mongodb'
import { WhatsAppMessage, User } from '@/models'
import { createNotification } from '@/lib/createNotification'
import { appBaseUrl } from '@/lib/mailer'
import { getWhatsAppSettings, whatsAppConnected } from './settings'
import { sendTemplate, listTemplates, createTemplate, editTemplate, uploadTemplateSample, GraphError, friendlyGraphError } from './graph'
import { TEMPLATES, TEMPLATE_KEYS, templateName, templateDefinition, templateBody, compareTemplate, renderBody, buttonUrl, payButtonUrl, KIND_LABELS } from './templates'
import { templateContext } from './documents'

const MAX_ATTEMPTS = 5
const BACKOFF_MIN = [1, 5, 15, 60, 180]

// ─── Template statuses ───────────────────────────────────────────────────────

const G = globalThis
const tplCache = G.__waTplCache ?? (G.__waTplCache = { key: null, at: 0, value: null })
const TPL_TTL_MS = 5 * 60_000

export function invalidateTemplateStatuses() {
  tplCache.key = null
  tplCache.value = null
}

/**
 * { templates: { [key]: { name, status, differs, reason, needsBank, … } }, error } for
 * the CRM's templates as the WhatsApp Business account has them. `error` when Meta
 * could not be asked.
 */
export async function templateStatuses(settings, { fresh = false } = {}) {
  const ctx = await templateContext(settings)
  const cacheKey = JSON.stringify([settings.wabaId, ctx])
  if (!fresh && tplCache.key === cacheKey && Date.now() - tplCache.at < TPL_TTL_MS) return tplCache.value
  const out = { templates: {}, error: null, checkedAt: new Date().toISOString(), hasBank: ctx.hasBank }
  let remote = []
  if (!settings.wabaId || !settings.accessToken) {
    out.error = 'Enter the WhatsApp Business account ID and the access token first.'
  } else {
    try { remote = await listTemplates(settings) } catch (err) { out.error = friendlyGraphError(err) }
  }
  for (const key of TEMPLATE_KEYS) {
    const name = templateName(settings.templatePrefix, key)
    const def = templateDefinition(key, ctx)
    const found = remote.find(t => t.name === name && t.language === settings.language)
    out.templates[key] = {
      key, name, label: TEMPLATES[key].label, when: TEMPLATES[key].when,
      needsBank: !!TEMPLATES[key].needsBank && !ctx.hasBank,
      group: TEMPLATES[key].group, body: templateBody(key, ctx), vars: TEMPLATES[key].vars,
      button: TEMPLATES[key].button?.text ?? null, buttonUrl: buttonUrl(key, ctx.baseUrl),
      image: TEMPLATES[key].header ? `/${TEMPLATES[key].header.sample.replace(/^public\//, '')}` : null,
      payButton: TEMPLATES[key].payButton?.text ?? null, payButtonUrl: payButtonUrl(key, ctx.baseUrl),
      ...(out.error ? { status: 'UNKNOWN', differs: false } : compareTemplate(found, def)),
    }
  }
  tplCache.key = cacheKey
  tplCache.at = Date.now()
  tplCache.value = out
  return out
}

/** The definition as submitted; an image header's sample picture is uploaded first. */
async function definitionToSubmit(settings, key, ctx) {
  const sample = TEMPLATES[key].header?.sample
  if (!sample) return templateDefinition(key, ctx)
  const bytes = await readFile(path.join(process.cwd(), sample))
  const headerHandle = await uploadTemplateSample(settings, {
    bytes, mime: /\.png$/i.test(sample) ? 'image/png' : 'image/jpeg', filename: path.basename(sample),
  })
  return templateDefinition(key, ctx, { headerHandle })
}

/**
 * Submit the CRM's templates to Meta: the missing ones (create), or with `update`
 * the ones whose text differs (edit: they go back to review).
 * @returns {Promise<{ results: [{ key, name, ok, action, status?, error? }] }>}
 */
export async function submitTemplates(settings, { keys = TEMPLATE_KEYS, update = false } = {}) {
  const ctx = await templateContext(settings)
  const st = await templateStatuses(settings, { fresh: true })
  if (st.error) throw Object.assign(new Error(st.error), { status: 409 })
  const results = []
  for (const key of keys) {
    const t = st.templates[key]
    if (!t) continue
    if (TEMPLATES[key].needsBank && !ctx.hasBank) {
      results.push({ key, name: t.name, ok: false, action: 'skip', error: 'Choose the bank account in Payment details first: this template carries it.' })
      continue
    }
    try {
      if (t.status === 'MISSING') {
        const r = await createTemplate(settings, await definitionToSubmit(settings, key, ctx))
        results.push({ key, name: t.name, ok: true, action: 'create', status: r?.status ?? 'PENDING' })
      } else if (update && t.differs && t.id) {
        const { components } = await definitionToSubmit(settings, key, ctx)
        await editTemplate(settings, t.id, { components })
        results.push({ key, name: t.name, ok: true, action: 'update', status: 'PENDING' })
      }
    } catch (err) {
      results.push({ key, name: t.name, ok: false, action: t.status === 'MISSING' ? 'create' : 'update', error: friendlyGraphError(err) })
    }
  }
  invalidateTemplateStatuses()
  return { results }
}

/**
 * null when the template can be sent (approved, or Meta could not be asked: then
 * sending finds out), else why not.
 */
export async function templateProblem(settings, key) {
  const st = await templateStatuses(settings)
  if (st.error) return null
  const t = st.templates[key]
  if (!t || t.status === 'APPROVED') return null
  const name = t.name
  if (t.status === 'MISSING') return `The “${name}” template is not on the WhatsApp Business account yet. Submit the templates in Configuration → WhatsApp.`
  if (t.status === 'PENDING' || t.status === 'IN_APPEAL') return `The “${name}” template is waiting for Meta’s approval.`
  if (t.status === 'REJECTED') return `Meta rejected the “${name}” template${t.reason ? ` (${t.reason})` : ''}.`
  return `The “${name}” template is ${t.status.toLowerCase().replace(/_/g, ' ')} at Meta.`
}

// ─── Sending ─────────────────────────────────────────────────────────────────

function nextAttemptAt(attempts) {
  const min = BACKOFF_MIN[Math.min(attempts - 1, BACKOFF_MIN.length - 1)] ?? 60
  return new Date(Date.now() + min * 60_000)
}

/** Send one claimed (SENDING) row and record the outcome. */
async function deliver(row, settings) {
  const attempts = (row.attempts ?? 0) + 1
  try {
    if (!whatsAppConnected(settings)) throw new GraphError('WhatsApp is not connected (Configuration → WhatsApp).', { retryable: false })
    const { wamid } = await sendTemplate(settings, {
      to: row.to,
      name: row.template.name,
      language: row.template.language,
      params: row.template.params ?? [],
      button: row.template.button,
      payButton: row.template.payButton ?? null,
      headerImage: row.template.headerImage ?? null,
    })
    return WhatsAppMessage.findOneAndUpdate(
      { _id: row._id },
      { $set: { status: 'SENT', wamid, sentAt: new Date(), attempts, nextAttemptAt: null, error: { code: null, message: null } } },
      { new: true },
    ).lean()
  } catch (err) {
    const retry = err instanceof GraphError && err.retryable && attempts < MAX_ATTEMPTS
    const set = {
      attempts,
      error: { code: err?.code != null ? String(err.code) : null, message: friendlyGraphError(err) },
      ...(retry
        ? { status: 'QUEUED', nextAttemptAt: nextAttemptAt(attempts) }
        : { status: 'FAILED', failedAt: new Date(), nextAttemptAt: null }),
    }
    if (!(err instanceof GraphError)) console.error('[whatsapp] sending failed', err)
    return WhatsAppMessage.findOneAndUpdate({ _id: row._id }, { $set: set }, { new: true }).lean()
  }
}

/**
 * Write the message and (sendNow) send it at once.
 * @returns {Promise<{ row: object|null, duplicate: boolean }>} duplicate: an automatic
 *          message with this dedupeKey exists already (nothing new was written).
 */
export async function createAndSend({
  kind, key, to, toName = null, params = [], button = null, payButton = null, headerImage = null,
  invoiceId = null, quotationId = null, clientId = null, aboutUserId = null,
  trigger = 'MANUAL', dedupeKey = undefined, userId = null, sendNow = true, settings = null,
}) {
  await connectDB()
  const s = settings ?? await getWhatsAppSettings()
  const ctx = await templateContext(s)
  let row
  try {
    row = await WhatsAppMessage.create({
      direction: 'OUT', kind, trigger, to, toName,
      template: { name: templateName(s.templatePrefix, key), language: s.language, params, button, payButton, headerImage },
      text: renderBody(templateBody(key, ctx), params),
      invoiceId, quotationId, clientId, aboutUserId,
      status: sendNow ? 'SENDING' : 'QUEUED',
      dedupeKey, createdBy: userId,
    })
  } catch (err) {
    if (err?.code === 11000 && dedupeKey) return { row: null, duplicate: true }
    throw err
  }
  if (!sendNow) return { row: row.toObject(), duplicate: false }
  return { row: await deliver(row.toObject(), s), duplicate: false }
}

/** An automatic message that was not sent, kept (with its reason) so it shows on the invoice. */
export async function recordSkipped({ kind, key, to = null, toName = null, reason, invoiceId = null, quotationId = null, clientId = null, aboutUserId = null, dedupeKey = undefined, settings = null }) {
  await connectDB()
  const s = settings ?? await getWhatsAppSettings()
  try {
    await WhatsAppMessage.create({
      direction: 'OUT', kind, trigger: 'AUTO', to, toName,
      template: key ? { name: templateName(s.templatePrefix, key), language: s.language } : undefined,
      invoiceId, quotationId, clientId, aboutUserId,
      status: 'SKIPPED', error: { code: null, message: reason }, dedupeKey,
    })
  } catch (err) {
    if (err?.code !== 11000) throw err
  }
}

const GREETING_GRACE_MS = 24 * 3_600_000

/**
 * A New Year greeting can be scheduled while Meta still reviews its template. Rows that
 * are due then wait (5 minutes at a time) instead of failing one by one; once the template
 * is refused, or a day has passed since the chosen time, they are given up.
 */
async function holdGreetings(settings) {
  const now = new Date()
  const due = { kind: 'NEW_YEAR', direction: 'OUT', status: 'QUEUED', $or: [{ nextAttemptAt: null }, { nextAttemptAt: { $lte: now } }] }
  if (!await WhatsAppMessage.exists(due)) return
  const st = await templateStatuses(settings)
  const status = st.error ? null : st.templates.new_year?.status
  if (!status || status === 'APPROVED') return
  const late = { scheduledFor: { $lt: new Date(now.getTime() - GREETING_GRACE_MS) } }
  const refused = !['PENDING', 'IN_APPEAL'].includes(status)
  const problem = await templateProblem(settings, 'new_year')
  await WhatsAppMessage.updateMany(refused ? due : { $and: [due, late] },
    { $set: { status: 'FAILED', failedAt: now, nextAttemptAt: null, error: { code: null, message: `Not sent: ${problem}` } } })
  if (!refused) await WhatsAppMessage.updateMany(due, { $set: { nextAttemptAt: new Date(now.getTime() + 5 * 60_000) } })
}

/** Queued rows whose time has come (worker); also unsticks rows a crash left SENDING. */
export async function dispatchQueued({ limit = 25 } = {}) {
  await connectDB()
  const settings = await getWhatsAppSettings()
  // A send cut off by a restart: never sent twice, so it is marked failed for staff to resend.
  await WhatsAppMessage.updateMany(
    { status: 'SENDING', wamid: null, updatedAt: { $lt: new Date(Date.now() - 10 * 60_000) } },
    { $set: { status: 'FAILED', failedAt: new Date(), error: { code: null, message: 'Interrupted while sending (the CRM restarted). Send it again.' } } },
  )
  if (!settings.enabled || !whatsAppConnected(settings)) return { sent: 0, failed: 0 }
  await holdGreetings(settings)
  let sent = 0
  let failed = 0
  for (let i = 0; i < limit; i++) {
    const now = new Date()
    const row = await WhatsAppMessage.findOneAndUpdate(
      { direction: 'OUT', status: 'QUEUED', $or: [{ nextAttemptAt: null }, { nextAttemptAt: { $lte: now } }] },
      { $set: { status: 'SENDING' } },
      { new: true, sort: { createdAt: 1 } },
    ).lean()
    if (!row) break
    const out = await deliver(row, settings)
    if (out?.status === 'SENT') sent++
    else if (out?.status === 'FAILED') failed++
  }
  return { sent, failed }
}

// ─── Webhook: statuses and replies ───────────────────────────────────────────

const RANK = { QUEUED: 0, SENDING: 1, SENT: 2, DELIVERED: 3, READ: 4 }
const META_STATUS = { sent: 'SENT', delivered: 'DELIVERED', read: 'READ', failed: 'FAILED' }

/**
 * One entry of value.statuses[] from Meta. Meta can report "sent" before its answer to
 * the send (with the message id) has been saved here: then it waits a moment, once.
 */
export async function applyStatus(st, { retried = false } = {}) {
  const done = await applyStatusOnce(st)
  if (done || retried || !st?.id) return done
  if (await WhatsAppMessage.exists({ wamid: st.id })) return false
  await new Promise(r => setTimeout(r, 1500))
  return applyStatus(st, { retried: true })
}

async function applyStatusOnce(st) {
  const status = META_STATUS[st?.status]
  if (!status || !st.id) return false
  const at = st.timestamp ? new Date(Number(st.timestamp) * 1000) : new Date()
  if (status === 'FAILED') {
    const e = st.errors?.[0] ?? {}
    const res = await WhatsAppMessage.updateOne(
      { wamid: st.id, status: { $nin: ['DELIVERED', 'READ', 'FAILED'] } },
      { $set: { status: 'FAILED', failedAt: at, error: { code: e.code != null ? String(e.code) : null, message: friendlyGraphError({ code: e.code, details: e.error_data?.details, message: e.message || e.title }) } } },
    )
    return res.modifiedCount > 0
  }
  const lower = Object.keys(RANK).filter(k => RANK[k] < RANK[status])
  const set = { status }
  if (status === 'SENT') set.sentAt = at
  if (status === 'DELIVERED') set.deliveredAt = at
  if (status === 'READ') set.readAt = at
  const res = await WhatsAppMessage.updateOne({ wamid: st.id, status: { $in: lower } }, { $set: set })
  return res.modifiedCount > 0
}

function inboundText(m) {
  switch (m.type) {
    case 'text':        return m.text?.body ?? ''
    case 'button':      return m.button?.text ?? '[button]'
    case 'interactive': return m.interactive?.button_reply?.title ?? m.interactive?.list_reply?.title ?? '[reply]'
    case 'reaction':    return `Reacted ${m.reaction?.emoji ?? ''}`.trim()
    case 'image':       return `[photo]${m.image?.caption ? ` ${m.image.caption}` : ''}`
    case 'document':    return `[document${m.document?.filename ? `: ${m.document.filename}` : ''}]${m.document?.caption ? ` ${m.document.caption}` : ''}`
    case 'audio':       return '[voice message]'
    case 'video':       return '[video]'
    case 'sticker':     return '[sticker]'
    case 'location':    return '[location]'
    case 'contacts':    return '[contact card]'
    default:            return `[${m.type || 'message'}]`
  }
}

/** One entry of value.messages[] (a client wrote to the business number). */
export async function recordInbound(m, contacts = []) {
  if (!m?.id || !m.from) return null
  const name = contacts.find(c => c.wa_id === m.from)?.profile?.name ?? null
  // What it answers: the quoted message, else the last one sent to that number (30 days).
  let replyTo = null
  if (m.context?.id) replyTo = await WhatsAppMessage.findOne({ wamid: m.context.id }).lean()
  if (!replyTo) {
    replyTo = await WhatsAppMessage.findOne({ direction: 'OUT', to: m.from, status: { $in: ['SENT', 'DELIVERED', 'READ'] }, createdAt: { $gte: new Date(Date.now() - 30 * 86_400_000) } })
      .sort({ createdAt: -1 }).lean()
  }
  const text = inboundText(m).slice(0, 4000)
  let row
  try {
    row = await WhatsAppMessage.create({
      direction: 'IN', kind: 'INBOUND', trigger: 'WEBHOOK', from: m.from, toName: name, text,
      status: 'RECEIVED', wamid: m.id, dedupeKey: `in:${m.id}`,
      replyTo: replyTo?._id ?? null,
      invoiceId: replyTo?.invoiceId ?? null, quotationId: replyTo?.quotationId ?? null, clientId: replyTo?.clientId ?? null,
    })
  } catch (err) {
    if (err?.code === 11000) return null // Meta sent it again
    throw err
  }

  // Tell whoever sent the message it answers; Super Admins for automatic ones.
  let userIds = replyTo?.createdBy ? [replyTo.createdBy] : []
  if (!userIds.length) userIds = (await User.find({ role: 'SUPER_ADMIN', isActive: { $ne: false } }).select('_id').lean()).map(u => u._id)
  const about = replyTo ? ` about ${KIND_LABELS[replyTo.kind]?.toLowerCase() ?? 'a message'}` : ''
  const link = replyTo?.invoiceId ? `/admin/invoices/${replyTo.invoiceId}` : replyTo?.quotationId ? `/admin/quotations/${replyTo.quotationId}`
    : replyTo?.kind?.startsWith('DETAILS_') ? '/admin/details' : replyTo?.kind === 'NEW_YEAR' ? '/admin/new-year' : '/admin/config?tab=whatsapp'
  createNotification({
    userId: userIds,
    title: `WhatsApp reply from ${name || `+${m.from}`}${about}`,
    message: text.slice(0, 300),
    type: 'GENERAL',
    link,
  }).catch(() => {})
  return row
}

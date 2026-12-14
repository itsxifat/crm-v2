/**
 * lib/whatsapp/billing.js — SERVER-ONLY. The billing messages to clients on WhatsApp:
 *
 *   QUOTATION         a quotation (staff send it, or it goes when marked sent)
 *   INVOICE           an invoice with the bank details (staff, or when it is issued)
 *   PAYMENT_DETAILS   how to pay: the bank / mobile wallet accounts chosen in settings
 *   DUE_REMINDER      days before the due date (automatic, or staff send it)
 *   OVERDUE_REMINDER  after the due date while unpaid (automatic, or staff send it)
 *   SLIP_RECEIVED     staff: the client sent a transfer slip, accounts will check it
 *   PAYMENT_RECEIVED  a bank transfer was verified (automatic)
 *   PAYMENT_CONFIRMED a cash / cheque / mobile wallet / card payment was received (automatic)
 *   PAYMENT_SUCCESS   the client paid online with Enfinito Pay (automatic)
 *   INVOICE_PAID      the paid invoice, when the last payment lands (automatic, or staff)
 *
 * Envo / NCOM bills (their customers pay inside the product, never to the bank or on a
 * CRM link): ENVO_BILL / NCOM_BILL (an unpaid bill, 30 minutes after it arrives),
 * …_BILL_REMINDER (days before its due date) and …_PAYMENT (each payment).
 *
 * Template wording: lib/whatsapp/templates.js (the Enfinito template pack).
 *
 * Every message's button opens the document at /doc/<token> (lib/whatsapp/documents.js),
 * where the client reads it, saves it as PDF and pays online. Invoice, payment details
 * and the reminders also have Pay Online: the invoice's payment link /pay/<token>.
 *
 * Automatic messages never block what triggered them: the hooks (on*) catch
 * everything, and each writes at most one message per event (dedupeKey).
 */
import connectDB from '@/lib/mongodb'
import { Invoice, Quotation, Client, User, Lead, LeadActivity, Project, WhatsAppMessage } from '@/models'
import { CURRENCIES } from '@/lib/currencies'
import { getConfig } from '@/lib/getConfig'
import { PAYMENT_CHANNEL_LABELS, channelFromPaymentMethod } from '@/lib/finance/constants'
import { dhakaDayKey, dhakaDayStart, DHAKA_OFFSET_MS } from '@/lib/dhakaTime'
import { invoiceOutstanding, pendingPaymentTotal, round2, PAYABLE_INVOICE_STATUSES } from '@/lib/paymentLedger'
import { getWhatsAppSettings, whatsAppReady } from './settings'
import { TEMPLATES, KIND_TO_KEY, KIND_LABELS, cleanParam, renderBody, templateBody, hasDynamicButton, hasDynamicPayButton } from './templates'
import { PRODUCTS, PRODUCT_LIST, productOwning } from '@/lib/products/catalog'
import { pickWhatsAppNumber, toWhatsAppNumber, displayNumber } from './phone'
import { getOrCreateDocLink, templateContext } from './documents'
import { getOrCreateLink } from '@/lib/paymentLinks'
import { createAndSend, recordSkipped, templateProblem } from './outbox'
import { messageJson } from './view'
import { maskPhone } from '@/lib/pii'

const DAY_MS = 86_400_000

export function httpError(status, message) {
  return Object.assign(new Error(message), { status })
}

// "05 Nov 2026", as in the template pack.
const fmtDay = (d) => new Date(d).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'Asia/Dhaka' })

/** "৳ 45,000" / "৳ 45,000.50" / "$ 1,200": whole amounts without the decimals. */
export function money(n, cur) {
  const code = String(cur || 'BDT').toUpperCase()
  const sym = CURRENCIES.find(c => c.code === code)?.symbol ?? code
  const v = round2(Number(n) || 0)
  const whole = Math.abs(v - Math.round(v)) < 0.005
  return `${sym} ${v.toLocaleString('en-US', { minimumFractionDigits: whole ? 0 : 2, maximumFractionDigits: whole ? 0 : 2 })}`
}

/** "Network installation, Phase 1": an item description without its [code] and details. */
function itemTitle(desc) {
  const s = String(desc ?? '').replace(/^\[[^\]]*\]\s*/, '').trim()
  return (s.split(/\s+—\s+|\n/)[0] ?? '').trim()
}

/** What the document is for: the project's name, else its first item (and how many more). */
function serviceOf(items = [], projectName = null) {
  if (projectName) return cleanParam(projectName, 80)
  const list = Array.isArray(items) ? items : []
  const first = list.map(i => itemTitle(i?.description)).find(Boolean)
  if (!first) return 'our services'
  return cleanParam(list.length > 1 ? `${first} and ${list.length - 1} more` : first, 80)
}
const idOf = (v) => (v && typeof v === 'object' && v._id ? v._id : v) ?? null

/** Whole Dhaka days from today to `date` (negative once it has passed). */
export function daysUntil(date, now = new Date()) {
  return Math.round((dhakaDayStart(date).getTime() - dhakaDayStart(now).getTime()) / DAY_MS)
}

const fromProduct = (inv) => !!(inv?.envoId || inv?.ncomId)

// ENVO_BILL → { P: the product, step: 'BILL' }; …_BILL_REMINDER, …_PAYMENT.
const PRODUCT_KINDS = Object.fromEntries(PRODUCT_LIST.flatMap(P => ['BILL', 'BILL_REMINDER', 'PAYMENT'].map(step => [`${P.productId}_${step}`, { P, step }])))
/** The product message of this step for the invoice's product (ENVO_BILL…), or null for the CRM's own invoices. */
const productKind = (step, inv) => { const P = productOwning(inv); return P ? `${P.productId}_${step}` : null }
// Unpaid product bills get their message once they have waited this long (a customer paying at checkout gets none).
const BILL_AFTER_MS = 30 * 60_000

// ─── Recipients ───────────────────────────────────────────────────────────

/** Name to greet and the number to message for a client (contact person's phone first). */
export async function clientRecipient(clientId) {
  if (!clientId) return { name: null, number: null, candidates: [] }
  const client = await Client.findById(clientId).select('company contactPerson companyPhone altPhone userId').lean()
  const user = client?.userId ? await User.findById(client.userId).select('name phone').lean() : null
  const candidates = [user?.phone, client?.companyPhone, client?.altPhone].filter(Boolean)
  return {
    name: client?.contactPerson || user?.name || client?.company || null,
    number: pickWhatsAppNumber(candidates),
    candidates,
  }
}

async function quotationRecipient(q) {
  const own = { name: q.recipientName || q.recipientCompany || null, number: toWhatsAppNumber(q.recipientPhone) }
  if (own.number) return own
  if (q.clientId) {
    const c = await clientRecipient(idOf(q.clientId))
    return { name: own.name || c.name, number: c.number }
  }
  if (q.leadId) {
    const lead = await Lead.findById(idOf(q.leadId)).select('name phone alternatePhone company').lean()
    return { name: own.name || lead?.name || null, number: pickWhatsAppNumber([lead?.phone, lead?.alternatePhone]) }
  }
  return own
}

// ─── Composing ─────────────────────────────────────────────────────────────

const INVOICE_FIELDS = 'invoiceNumber status currency total paidAmount issueDate dueDate issuedAt sentAt paidAt clientId projectId projectIds items envoId ncomId'

/** Why this kind cannot be sent for this invoice now, or null. */
export function invoiceKindProblem(kind, inv) {
  if (!inv) return 'Invoice not found'
  const pk = PRODUCT_KINDS[kind]
  if (pk) {
    if (productOwning(inv)?.key !== pk.P.key) return `This message is for ${pk.P.label} bills.`
    if (inv.status === 'CANCELLED') return 'This bill was cancelled.'
    if (pk.step === 'PAYMENT') return null
    if (inv.status === 'PAID' || Math.max(0, invoiceOutstanding(inv)) <= 0.005) return 'This bill is paid.'
    if (pk.step === 'BILL_REMINDER' && !(inv.dueDate && daysUntil(inv.dueDate) >= 0)) return 'The bill has no due date ahead.'
    return null
  }
  if (fromProduct(inv)) return `The customer pays this invoice inside ${productOwning(inv).label}: use the ${productOwning(inv).label} bill messages.`
  if (inv.status === 'DRAFT') return 'Issue the invoice first.'
  if (inv.status === 'CANCELLED') return 'This invoice is cancelled.'
  const due = Math.max(0, invoiceOutstanding(inv))
  if (kind === 'INVOICE_PAID') return inv.status === 'PAID' ? null : 'The invoice is not fully paid yet.'
  if (kind === 'PAYMENT_RECEIVED' || kind === 'PAYMENT_CONFIRMED' || kind === 'PAYMENT_SUCCESS') return null
  if (kind === 'SLIP_RECEIVED') return inv.status === 'PAID' ? 'The invoice is paid already.' : null
  if (inv.status === 'PAID' || due <= 0.005) return 'The invoice is paid. Send the paid invoice instead.'
  if (kind === 'OVERDUE_REMINDER' && !(inv.dueDate && daysUntil(inv.dueDate) < 0)) return 'The invoice is not past its due date.'
  return null
}

/** Due or overdue: the reminder that fits the invoice today. */
export function reminderKindFor(inv) {
  return inv?.dueDate && daysUntil(inv.dueDate) < 0 ? 'OVERDUE_REMINDER' : 'DUE_REMINDER'
}

async function projectNameOf(inv) {
  const pid = inv.projectId ?? inv.projectIds?.[0] ?? null
  if (!pid) return null
  const p = await Project.findById(pid).select('name clientId').lean()
  // Never another client's project (old invoices could point at one).
  return p && String(p.clientId) === String(inv.clientId) ? p.name : null
}

/**
 * Values for an invoice message, in the template's {{1}}, {{2}}… order.
 * @param {object} p.payment  PAYMENT_RECEIVED / PAYMENT_CONFIRMED / PAYMENT_SUCCESS / INVOICE_PAID: { amount, date, txnId, method }
 */
async function invoiceParams(kind, inv, { name, payment = null }) {
  const cur = inv.currency
  const due = Math.max(0, invoiceOutstanding(inv))
  const greet = cleanParam(name || 'there', 60)
  const num = cleanParam(inv.invoiceNumber, 40)
  const dueDay = inv.dueDate ? fmtDay(inv.dueDate) : 'receipt'
  const service = () => projectNameOf(inv).then(p => serviceOf(inv.items, p))
  const pk = PRODUCT_KINDS[kind]
  if (pk) {
    if (pk.step === 'BILL') return [greet, num, serviceOf(inv.items), money(due, cur), inv.dueDate ? fmtDay(inv.dueDate) : 'on receipt']
    if (pk.step === 'BILL_REMINDER') return [greet, num, money(due, cur), dueDay]
    return [greet, num, money(payment?.amount ?? 0, cur), cleanParam(payment?.txnId || '—', 60), money(due, cur)]
  }
  switch (kind) {
    case 'INVOICE':
      return [greet, await service(), num, money(inv.total, cur), dueDay]
    case 'PAYMENT_DETAILS':
      return [greet, num, money(due, cur)]
    case 'DUE_REMINDER':
    case 'OVERDUE_REMINDER':
      return [greet, num, money(due, cur), await service(), dueDay]
    case 'SLIP_RECEIVED':
      return [greet, num]
    case 'PAYMENT_RECEIVED':
      return [greet, num, money(payment?.amount ?? 0, cur), fmtDay(payment?.date ?? new Date()), money(due, cur)]
    case 'PAYMENT_CONFIRMED':
      return [greet, num, money(payment?.amount ?? 0, cur), cleanParam(payment?.method || 'Other', 40), fmtDay(payment?.date ?? new Date()), money(due, cur)]
    case 'PAYMENT_SUCCESS':
      return [greet, num, money(payment?.amount ?? 0, cur), cleanParam(payment?.txnId || '—', 60), money(due, cur)]
    case 'INVOICE_PAID':
      return [greet, num, await service(), money(inv.paidAmount ?? inv.total, cur), fmtDay(inv.paidAt ?? payment?.date ?? new Date())]
    default:
      throw httpError(400, `Unknown message ${kind}`)
  }
}

/**
 * Everything one invoice message needs (recipient, values, button), or an error
 * with .status. `to` overrides the client's number.
 */
export async function composeInvoiceMessage({ kind, invoiceId, to = null, payment = null, userId = null, preview = false }) {
  await connectDB()
  const inv = await Invoice.findById(invoiceId).select(INVOICE_FIELDS).lean()
  const problem = invoiceKindProblem(kind, inv)
  if (problem) throw httpError(inv ? 409 : 404, problem)
  const recipient = await clientRecipient(inv.clientId)
  const number = to ? toWhatsAppNumber(to) : recipient.number
  if (to && !number) throw httpError(422, 'That is not a phone number WhatsApp can use. Write it with the country code, e.g. 8801712345678.')
  const params = await invoiceParams(kind, inv, { name: recipient.name, payment })
  const button = !hasDynamicButton(KIND_TO_KEY[kind]) ? null
    : preview ? 'preview' : (await getOrCreateDocLink('INVOICE', inv._id, userId)).token
  // Second button. CRM invoices: Pay Online, the invoice's Enfinito Pay link (one active link
  // per invoice, made if needed; it charges what is due when opened, so an old message stays
  // right). Envo: Pay Now opens the bill in Envo (its invoice id). NCOM: a fixed billing link.
  const t = TEMPLATES[KIND_TO_KEY[kind]]
  const payButton = !hasDynamicPayButton(KIND_TO_KEY[kind]) ? null
    : preview ? 'preview'
    : t.product ? String(inv[PRODUCTS[t.product].idField])
    : (await getOrCreateLink(inv, userId)).token
  return {
    kind, key: KIND_TO_KEY[kind], to: number, toName: recipient.name, params, button, payButton,
    invoiceId: inv._id, clientId: inv.clientId, invoice: inv,
  }
}

export async function composeQuotationMessage({ quotationId, to = null, userId = null, preview = false }) {
  await connectDB()
  const q = await Quotation.findById(quotationId)
  if (!q) throw httpError(404, 'Quotation not found')
  const j = q.toObject()
  if (j.status === 'REJECTED') throw httpError(409, 'This quotation was rejected. Move it back to draft to change and resend it.')
  const recipient = await quotationRecipient(j)
  const number = to ? toWhatsAppNumber(to) : recipient.number
  if (to && !number) throw httpError(422, 'That is not a phone number WhatsApp can use. Write it with the country code, e.g. 8801712345678.')
  const params = [
    cleanParam(recipient.name || 'there', 60),
    serviceOf(j.items),
    cleanParam(j.quotationNumber, 40),
    // Item prices only: the quotation shows no total, so neither does the message.
    j.itemPriceOnly ? 'as itemised' : money(j.total, j.currency),
    j.validUntil ? fmtDay(j.validUntil) : 'further notice',
  ]
  const button = preview ? 'preview' : (await getOrCreateDocLink('QUOTATION', j._id, userId)).token
  return {
    kind: 'QUOTATION', key: 'quotation', to: number, toName: recipient.name, params, button,
    quotationId: j._id, clientId: j.clientId ?? null, quotation: j,
  }
}

// ─── Staff sending ─────────────────────────────────────────────────────────

/**
 * Send one message now (a staff member's button). Throws with .status when it
 * cannot be sent; a message Meta refused comes back as a FAILED row.
 * A draft quotation sent this way is marked sent.
 */
export async function sendBillingMessage({ kind, invoiceId = null, quotationId = null, to = null, userId = null, userName = null }) {
  const settings = await getWhatsAppSettings()
  if (!whatsAppReady(settings)) throw httpError(409, 'WhatsApp is not set up. A Super Admin connects it in Configuration → WhatsApp.')
  const msg = kind === 'QUOTATION'
    ? await composeQuotationMessage({ quotationId, to, userId })
    : await composeInvoiceMessage({ kind, invoiceId, to, userId, payment: null })
  if (!msg.to) throw httpError(422, 'The client has no phone number. Enter the WhatsApp number to send to.')
  const problem = await templateProblem(settings, msg.key)
  if (problem) throw httpError(409, problem)
  const { row } = await createAndSend({ ...msg, trigger: 'MANUAL', userId, settings })
  if (kind === 'QUOTATION' && row?.status === 'SENT' && msg.quotation.status === 'DRAFT') {
    await markQuotationSent(msg.quotation, { userId, userName }).catch(err => console.error('[whatsapp] marking the quotation sent failed', err))
  }
  return row
}

/**
 * A draft quotation just went out on WhatsApp: DRAFT → SENT, and its lead (if still
 * NEW / CONTACTED) to PROPOSAL_SENT — what PATCH /api/quotations/:id/status does,
 * without sending it a second time.
 */
async function markQuotationSent(q, { userId, userName }) {
  const res = await Quotation.updateOne({ _id: q._id, status: 'DRAFT' }, { $set: { status: 'SENT', sentAt: q.sentAt ?? new Date() } })
  if (!res.modifiedCount || q.sourceType !== 'LEAD' || !q.leadId) return
  const lead = await Lead.findOneAndUpdate(
    { _id: q.leadId, status: { $in: ['NEW', 'CONTACTED'] } },
    { $set: { status: 'PROPOSAL_SENT' } },
  ).lean()
  if (!lead) return
  await new LeadActivity({
    leadId: lead._id, type: 'update',
    note: `Status: ${lead.status} → PROPOSAL_SENT (quotation ${q.quotationNumber} sent on WhatsApp)`,
    createdById: userId, createdByName: userName || 'Unknown',
  }).save()
}

// ─── Automatic messages ──────────────────────────────────────────────────────

/**
 * Compose and send an automatic message, or record why it was not sent.
 * Never throws.
 */
async function sendAuto({ kind, dedupeKey, invoiceId = null, quotationId = null, payment = null, settings }) {
  const key = KIND_TO_KEY[kind]
  try {
    if (await WhatsAppMessage.exists({ dedupeKey })) return null
    const msg = kind === 'QUOTATION'
      ? await composeQuotationMessage({ quotationId })
      : await composeInvoiceMessage({ kind, invoiceId, payment })
    if (!msg.to) {
      await recordSkipped({ kind, key, reason: 'Not sent: the client has no phone number.', invoiceId: msg.invoiceId ?? null, quotationId: msg.quotationId ?? null, clientId: msg.clientId, dedupeKey, settings })
      return null
    }
    const problem = await templateProblem(settings, key)
    if (problem) {
      await recordSkipped({ kind, key, to: msg.to, toName: msg.toName, reason: `Not sent: ${problem}`, invoiceId: msg.invoiceId ?? null, quotationId: msg.quotationId ?? null, clientId: msg.clientId, dedupeKey, settings })
      return null
    }
    const { row } = await createAndSend({ ...msg, trigger: 'AUTO', dedupeKey, settings })
    return row
  } catch (err) {
    if (!err?.status) console.error(`[whatsapp] automatic ${kind} failed`, err)
    return null
  }
}

/** An invoice was issued (draft → sent): send it, if that is switched on. */
export async function onInvoiceIssued(invoice) {
  try {
    const settings = await getWhatsAppSettings()
    if (!whatsAppReady(settings) || !settings.auto.invoiceOnIssue || fromProduct(invoice)) return
    const id = idOf(invoice._id ?? invoice.id)
    const at = new Date(invoice.issuedAt ?? Date.now()).getTime()
    await sendAuto({ kind: 'INVOICE', invoiceId: id, dedupeKey: `issued:${id}:${at}`, settings })
  } catch (err) {
    console.error('[whatsapp] onInvoiceIssued', err)
  }
}

/** A quotation was marked sent: send it, if that is switched on. */
export async function onQuotationSent(quotation) {
  try {
    const settings = await getWhatsAppSettings()
    if (!whatsAppReady(settings) || !settings.auto.quotationOnSend) return
    const id = idOf(quotation._id ?? quotation.id)
    const at = new Date(quotation.sentAt ?? Date.now()).getTime()
    // Staff may have just sent it on WhatsApp themselves.
    if (await WhatsAppMessage.exists({ quotationId: id, kind: 'QUOTATION', status: { $in: ['SENT', 'DELIVERED', 'READ'] }, createdAt: { $gte: new Date(Date.now() - 10 * 60_000) } })) return
    await sendAuto({ kind: 'QUOTATION', quotationId: id, dedupeKey: `quotation:${id}:${at}`, settings })
  } catch (err) {
    console.error('[whatsapp] onQuotationSent', err)
  }
}

// Only these are "your bank transfer has been verified".
const BANK_TRANSFER_CHANNELS = ['BANK_TRANSFER', 'BEFTN', 'RTGS', 'NPSB']
const CLIENT_CHANNEL_LABELS = { ...PAYMENT_CHANNEL_LABELS, CHEQUE: 'Cheque', AC_PAYEE_CHEQUE: 'Cheque', MFS: 'Mobile wallet' }

/** How the client paid, as they know it: "Cash", "bKash", "Cheque" (the configured method's name, else the channel's). */
async function paymentMethodLabel(channel, paymentMethod) {
  if (paymentMethod && (!channel || channelFromPaymentMethod(paymentMethod) === channel)) {
    const { paymentMethods } = await getConfig()
    const label = paymentMethods.find(m => m.value === paymentMethod)?.label
    if (label) return label
  }
  return CLIENT_CHANNEL_LABELS[channel] ?? null
}

/**
 * A payment was booked on an invoice (settleInvoicePayment): "bank transfer verified",
 * "payment received" (cash, cheque, mobile wallet, card) or "payment successful" (online,
 * Enfinito Pay) with the balance left, then — when it settled the invoice — the paid invoice.
 * Withholding-only settlements (VDS/TDS certificates) send only the paid invoice.
 * @param {object} p.invoice  the invoice after the payment (lean)
 * @param {string|null} p.channel  the ledger row's channel (PAYMENT_CHANNELS)
 */
export async function onInvoiceSettled({ invoice, cash = 0, online = false, channel = null, paymentMethod = null, txnId = null, reference = null, transactionId = null, date = null }) {
  try {
    if (!invoice) return
    const settings = await getWhatsAppSettings()
    if (!whatsAppReady(settings)) return
    const id = idOf(invoice._id)
    // Envo / NCOM: each payment that reaches the CRM, with the gateway's transaction id
    // (the ledger reference; never our internal ENVOP… id). No separate "paid invoice".
    if (fromProduct(invoice)) {
      if (cash > 0 && settings.auto.products !== false) {
        const ref = reference && reference !== invoice.invoiceNumber ? reference : null
        await sendAuto({ kind: productKind('PAYMENT', invoice), invoiceId: id, payment: { amount: cash, date: date ?? new Date(), txnId: ref }, dedupeKey: `payment:${id}:${transactionId ?? Date.now()}`, settings })
      }
      return
    }
    if (cash > 0 && settings.auto.paymentReceived) {
      const kind = online ? 'PAYMENT_SUCCESS' : BANK_TRANSFER_CHANNELS.includes(channel) ? 'PAYMENT_RECEIVED' : 'PAYMENT_CONFIRMED'
      const method = kind === 'PAYMENT_CONFIRMED' ? await paymentMethodLabel(channel, paymentMethod) : null
      await sendAuto({ kind, invoiceId: id, payment: { amount: cash, date: date ?? new Date(), txnId, method }, dedupeKey: `payment:${id}:${transactionId ?? Date.now()}`, settings })
    }
    if (invoice.status === 'PAID' && settings.auto.invoicePaid) {
      const at = new Date(invoice.paidAt ?? Date.now()).getTime()
      await sendAuto({ kind: 'INVOICE_PAID', invoiceId: id, dedupeKey: `paid:${id}:${at}`, settings })
    }
  } catch (err) {
    console.error('[whatsapp] onInvoiceSettled', err)
  }
}

// ─── Reminders ───────────────────────────────────────────────────────────

const SEND_UNTIL_HOUR = 21  // no reminders late in the evening (Dhaka)

/**
 * The reminder an invoice is due for today, or null:
 * { kind, stage } — stage: 'before' | 'due' | 'overdue-<n>' (n from 0).
 */
export function reminderStage(inv, r, now = new Date()) {
  if (!inv?.dueDate) return null
  const d = daysUntil(inv.dueDate, now)
  const issued = inv.issuedAt ?? inv.sentAt ?? inv.issueDate
  const issuedBeforeToday = issued ? dhakaDayKey(issued) < dhakaDayKey(now) : true
  if (d >= 1) {
    return r.daysBefore > 0 && d <= r.daysBefore && issuedBeforeToday ? { kind: 'DUE_REMINDER', stage: 'before' } : null
  }
  if (d === 0) return r.onDueDate && issuedBeforeToday ? { kind: 'DUE_REMINDER', stage: 'due' } : null
  if (r.overdueMax <= 0) return null
  const late = -d                      // 1 = the day after the due date
  const every = r.overdueEvery > 0 ? r.overdueEvery : null
  const n = every ? Math.floor((late - 1) / every) : 0
  if (n >= r.overdueMax || (!every && late > 1 + 2)) return null
  // Only on the stage's own day or the two after (a CRM that was off catches up, a long-overdue invoice does not start now).
  const stageDay = 1 + n * (every ?? 0)
  if (late - stageDay > 2) return null
  return { kind: 'OVERDUE_REMINDER', stage: `overdue-${n}` }
}

/**
 * Envo / NCOM bills still unpaid in the CRM (DRAFT until the product reports them paid):
 *  - the bill, once, when it has waited BILL_AFTER_MS (a customer paying at checkout gets
 *    none) and is not past its due date (then the product suspends and tells them);
 *  - one reminder `daysBefore` days ahead of the due date (the due-reminder setting), never
 *    on the day the bill went.
 * Bills older than two weeks are left alone. A template still in review is waited for.
 */
async function runProductBills(settings, now) {
  const r = settings.reminders
  const out = { checked: 0, sent: 0, skipped: 0 }
  const problems = {}
  for (const kind of Object.keys(PRODUCT_KINDS)) {
    if (PRODUCT_KINDS[kind].step !== 'PAYMENT') problems[kind] = await templateProblem(settings, KIND_TO_KEY[kind])
  }
  const invoices = await Invoice.find({
    status: 'DRAFT',
    $or: PRODUCT_LIST.map(P => ({ [P.idField]: { $ne: null } })),
    createdAt: { $gte: new Date(now.getTime() - 14 * DAY_MS), $lte: new Date(now.getTime() - BILL_AFTER_MS) },
  }).select(`${INVOICE_FIELDS} createdAt`).lean()

  for (const inv of invoices) {
    const P = productOwning(inv)
    if (!P) continue
    out.checked++
    if (Math.max(0, invoiceOutstanding(inv)) <= 0.005) continue
    const billKind = `${P.productId}_BILL`
    const remKind = `${P.productId}_BILL_REMINDER`
    const billKey = `bill:${inv._id}`
    // Sent already: automatically, or by staff from the invoice.
    const billed = await WhatsAppMessage.exists({ $or: [{ dedupeKey: billKey }, { invoiceId: inv._id, kind: billKind, status: { $ne: 'FAILED' } }] })
    if (!billed) {
      if (inv.dueDate && daysUntil(inv.dueDate, now) < 0) continue
      if (problems[billKind]) continue   // waits for the template
      const row = await sendAuto({ kind: billKind, invoiceId: inv._id, dedupeKey: billKey, settings })
      row ? out.sent++ : out.skipped++
      continue
    }
    if (!r.enabled || !(r.daysBefore > 0) || !inv.dueDate || problems[remKind]) continue
    const d = daysUntil(inv.dueDate, now)
    if (d < 1 || d > r.daysBefore) continue
    const remKey = `bill-reminder:${inv._id}:${dhakaDayKey(inv.dueDate)}`
    if (await WhatsAppMessage.exists({ dedupeKey: remKey })) continue
    const recent = await WhatsAppMessage.exists({
      invoiceId: inv._id, kind: { $in: [billKind, remKind] }, status: { $nin: ['SKIPPED', 'FAILED'] },
      createdAt: { $gte: new Date(now.getTime() - 20 * 3_600_000) },
    })
    if (recent) continue
    const row = await sendAuto({ kind: remKind, invoiceId: inv._id, dedupeKey: remKey, settings })
    row ? out.sent++ : out.skipped++
  }
  return out
}

/**
 * One pass over the unpaid invoices: sends the reminders that are due today
 * (worker, every few minutes in the sending hours; POST /api/cron/whatsapp).
 */
export async function runReminderPass({ now = new Date(), force = false } = {}) {
  await connectDB()
  const settings = await getWhatsAppSettings()
  const r = settings.reminders
  const out = { checked: 0, sent: 0, skipped: 0, waiting: null, bills: null }
  const productsOn = settings.auto.products !== false
  if (!whatsAppReady(settings) || (!r.enabled && !productsOn)) return { ...out, waiting: 'off' }
  const hour = new Date(now.getTime() + DHAKA_OFFSET_MS).getUTCHours()
  if (!force && (hour < r.hour || hour >= SEND_UNTIL_HOUR)) return { ...out, waiting: `sending hours ${r.hour}:00–${SEND_UNTIL_HOUR}:00` }
  if (productsOn) out.bills = await runProductBills(settings, now)
  if (!r.enabled) return out

  const [dueProblem, overdueProblem] = await Promise.all([
    templateProblem(settings, 'reminder'),
    templateProblem(settings, 'overdue'),
  ])
  // Due dates that can need a reminder today: from the end of the overdue schedule to `daysBefore` ahead.
  const lastOverdueDay = 1 + Math.max(0, r.overdueMax - 1) * (r.overdueEvery || 0) + 2
  const from = dhakaDayStart(now, -lastOverdueDay)
  const to = dhakaDayStart(now, Math.max(0, r.daysBefore) + 1)
  const invoices = await Invoice.find({
    status: { $in: PAYABLE_INVOICE_STATUSES },
    dueDate: { $gte: from, $lt: to },
    envoId: null, ncomId: null,
  }).select(INVOICE_FIELDS).lean()

  for (const inv of invoices) {
    out.checked++
    const st = reminderStage(inv, r, now)
    if (!st) continue
    if (st.kind === 'DUE_REMINDER' ? dueProblem : overdueProblem) continue   // waits for the template
    const due = Math.max(0, invoiceOutstanding(inv) - await pendingPaymentTotal({ invoiceId: inv._id }))
    if (due <= 0.005) continue
    const dedupeKey = `reminder:${inv._id}:${dhakaDayKey(inv.dueDate)}:${st.stage}`
    if (await WhatsAppMessage.exists({ dedupeKey })) continue
    // Never two reminders for one invoice within a day (e.g. catching up after downtime).
    const recent = await WhatsAppMessage.exists({
      invoiceId: inv._id, kind: { $in: ['DUE_REMINDER', 'OVERDUE_REMINDER'] }, status: { $nin: ['SKIPPED', 'FAILED'] },
      createdAt: { $gte: new Date(now.getTime() - 20 * 3_600_000) },
    })
    if (recent) continue
    const row = await sendAuto({ kind: st.kind, invoiceId: inv._id, dedupeKey, settings })
    if (row) out.sent++
    else out.skipped++
  }
  return out
}

// ─── The invoice / quotation page's WhatsApp card ──────────────────────────

/** The next automatic reminder for an invoice: { kind, label, date } or null. */
async function nextReminder(inv, r) {
  if (!r.enabled || !inv.dueDate || !PAYABLE_INVOICE_STATUSES.includes(inv.status)) return null
  const sent = new Set(await WhatsAppMessage.distinct('dedupeKey', { invoiceId: inv._id, dedupeKey: { $regex: `^reminder:${inv._id}:` } }))
  const dueKey = dhakaDayKey(inv.dueDate)
  for (let i = 0; i <= 90; i++) {
    const day = new Date(Date.now() + i * DAY_MS)
    const st = reminderStage(inv, r, day)
    if (!st || sent.has(`reminder:${inv._id}:${dueKey}:${st.stage}`)) continue
    // Today, the stage goes out at the sending hour (or already went: then it is in `sent`).
    return { kind: st.kind, label: KIND_LABELS[st.kind], date: dhakaDayStart(day).toISOString(), hour: r.hour }
  }
  return null
}

const ACTION_LABELS = {
  QUOTATION: 'Send quotation',
  INVOICE: 'Send invoice',
  PAYMENT_DETAILS: 'Send payment details',
  DUE_REMINDER: 'Send reminder',
  OVERDUE_REMINDER: 'Send overdue reminder',
  SLIP_RECEIVED: 'Slip received',
  INVOICE_PAID: 'Send paid invoice',
  ...Object.fromEntries(Object.entries(PRODUCT_KINDS).filter(([, v]) => v.step !== 'PAYMENT')
    .map(([k, v]) => [k, v.step === 'BILL' ? `Send ${v.P.label} bill` : 'Send reminder'])),
}

/**
 * What the WhatsApp card on an invoice or a quotation shows: whether WhatsApp is on,
 * who it goes to, the messages staff can send now (with their text), the history,
 * and (invoices) the automatic messages.
 */
export async function whatsappPanel({ invoiceId = null, quotationId = null, seeContact = false }) {
  await connectDB()
  const settings = await getWhatsAppSettings()
  const ready = whatsAppReady(settings)
  const ctx = await templateContext(settings)
  const filter = invoiceId ? { invoiceId } : { quotationId }
  const rows = await WhatsAppMessage.find(filter).sort({ createdAt: -1 }).limit(50).populate('createdBy', 'name').lean()
  const messages = rows.map(m => messageJson(m, { seeContact }))
  const base = { ready, messages, actions: [], recipient: null, auto: null }
  if (!ready) return base

  let kinds
  let recipient
  let compose
  let inv = null
  if (invoiceId) {
    inv = await Invoice.findById(invoiceId).select(INVOICE_FIELDS).lean()
    if (!inv) return base
    recipient = await clientRecipient(inv.clientId)
    kinds = fromProduct(inv)
      ? [productKind('BILL', inv), productKind('BILL_REMINDER', inv)]
      : ['INVOICE', 'PAYMENT_DETAILS', reminderKindFor(inv), 'SLIP_RECEIVED', 'INVOICE_PAID']
    compose = (kind) => composeInvoiceMessage({ kind, invoiceId, preview: true })
  } else {
    const q = await Quotation.findById(quotationId).select('recipientName recipientCompany recipientPhone clientId leadId status').lean()
    if (!q) return base
    recipient = await quotationRecipient(q)
    kinds = ['QUOTATION']
    compose = () => composeQuotationMessage({ quotationId, preview: true })
  }

  const actions = []
  for (const kind of kinds) {
    const key = KIND_TO_KEY[kind]
    let reason = inv ? invoiceKindProblem(kind, inv) : null
    let preview = null
    if (!reason) {
      try {
        const msg = await compose(kind)
        preview = renderBody(templateBody(key, ctx), msg.params)
      } catch (err) {
        reason = err?.status ? err.message : 'Could not prepare this message'
      }
    }
    const templateIssue = reason ? null : await templateProblem(settings, key)
    actions.push({
      kind, key, label: ACTION_LABELS[kind], template: TEMPLATES[key].label,
      available: !reason && !templateIssue, reason: reason || templateIssue, preview,
      button: TEMPLATES[key].button?.text ?? null,
      payButton: TEMPLATES[key].payButton?.text ?? null,
    })
  }

  const shown = recipient.number ? displayNumber(recipient.number) : null
  return {
    ...base,
    actions,
    recipient: { name: recipient.name, number: shown ? (seeContact ? shown : maskPhone(shown)) : null, masked: !seeContact },
    auto: invoiceId && inv && fromProduct(inv)
      ? { product: productOwning(inv).label, products: settings.auto.products !== false, reminders: settings.reminders }
      : invoiceId
      ? {
          invoiceOnIssue: settings.auto.invoiceOnIssue,
          paymentReceived: settings.auto.paymentReceived,
          invoicePaid: settings.auto.invoicePaid,
          reminders: settings.reminders,
          next: inv && !fromProduct(inv) ? await nextReminder(inv, settings.reminders) : null,
        }
      : { quotationOnSend: settings.auto.quotationOnSend },
  }
}

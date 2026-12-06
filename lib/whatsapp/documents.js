/**
 * lib/whatsapp/documents.js — SERVER-ONLY. Document links (/doc/<token>): what a
 * client sees when they tap "View invoice" / "View quotation" in a WhatsApp message,
 * without signing in. Also the company's payment details, as listed on that page and
 * in the "payment details" message.
 *
 * The page shows the same print layout the CRM prints (InvoicePrintView,
 * QuotationPrintView), fed only client-safe fields: the ones the client portal shows.
 */
import crypto from 'node:crypto'
import connectDB from '@/lib/mongodb'
import { DocumentLink, Invoice, Quotation, ProjectPayment, MoneyAccount } from '@/models'
import { appBaseUrl } from '@/lib/mailer'
import { getCompanyProfile } from '@/lib/finance/settings'
import { getConfig } from '@/lib/getConfig'
import { getPaySettings, payReady } from '@/lib/integrations/settings'
import { amountPayableOnline, notPayableReason } from '@/lib/onlinePayments'
import { getOrCreateLink, payUrl } from '@/lib/paymentLinks'
import { MFS_PROVIDER_LABELS } from '@/lib/finance/constants'
import { getWhatsAppSettings } from './settings'
import { productOwning } from '@/lib/products/catalog'

const TOKEN_RE = /^[A-Za-z0-9_-]{32}$/

export const docUrl = (token) => `${appBaseUrl()}/doc/${token}`

async function activeLink(kind, refId) {
  return DocumentLink.findOne({ kind, refId, status: 'ACTIVE' }).select('+token').lean()
}

/** The document's link, made if there is none. */
export async function getOrCreateDocLink(kind, refId, userId = null) {
  await connectDB()
  const existing = await activeLink(kind, refId)
  if (existing) return existing
  try {
    const doc = await new DocumentLink({ token: crypto.randomBytes(24).toString('base64url'), kind, refId, createdBy: userId }).save()
    return DocumentLink.findById(doc._id).select('+token').lean()
  } catch (err) {
    if (err?.code === 11000) return activeLink(kind, refId)
    throw err
  }
}

export async function findDocLink(token) {
  if (!TOKEN_RE.test(String(token ?? ''))) return null
  await connectDB()
  return DocumentLink.findOne({ token, status: 'ACTIVE' }).select('+token').lean()
}

export async function recordDocView(link) {
  await DocumentLink.updateOne({ _id: link._id }, { $inc: { views: 1 }, $set: { lastViewedAt: new Date() } })
}

// ─── Payment details ───────────────────────────────────────────────────────

const WALLET = { MERCHANT: 'merchant', PERSONAL: 'personal', AGENT: 'agent' }

function accountBlock(a) {
  if (a.type === 'MFS') {
    const provider = MFS_PROVIDER_LABELS[a.mfsProvider] ?? a.name
    const title = `${provider}${a.walletType && WALLET[a.walletType] ? ` (${WALLET[a.walletType]})` : ''}`
    return { title, lines: [['Number', a.accountNumber || '—'], ...(a.accountName ? [['Name', a.accountName]] : [])] }
  }
  if (a.type === 'BANK_CURRENT' || a.type === 'BANK_SAVINGS') {
    return {
      title: a.bankName || a.name,
      lines: [
        ['Account name', a.accountName],
        ['Account number', a.accountNumber],
        ['Branch', a.branchName],
        ['Routing number', a.routingNumber],
        ['SWIFT', a.swiftCode],
      ].filter(([, v]) => v),
    }
  }
  return { title: a.name, lines: a.accountNumber ? [['Number', a.accountNumber]] : [] }
}

/** An account's lines in the templates, in the pack's style (*Bank:* …, *Account no:* …). */
function accountTemplateLines(a) {
  if (a.type === 'MFS') {
    const provider = MFS_PROVIDER_LABELS[a.mfsProvider] ?? a.name
    return [`*${provider}${a.walletType && WALLET[a.walletType] ? ` (${WALLET[a.walletType]})` : ''}:* ${a.accountNumber || '—'}`]
  }
  if (a.type === 'BANK_CURRENT' || a.type === 'BANK_SAVINGS') {
    return [
      ['Bank', a.bankName || a.name],
      ['Account name', a.accountName],
      ['Account no', a.accountNumber],
      ['Branch', a.branchName],
      ['Routing no', a.routingNumber],
      ['SWIFT', a.swiftCode],
    ].filter(([, v]) => v).map(([k, v]) => `*${k}:* ${String(v).replace(/\s+/g, ' ').trim()}`)
  }
  return a.accountNumber ? [`*${a.name}:* ${a.accountNumber}`] : []
}

/**
 * The accounts chosen in Configuration → WhatsApp, in that order:
 *  blocks         [{ title, lines: [[label, value]] }] for the invoice page
 *  templateBlock  the lines the templates carry in place of the pack's [Bank Name]…
 *  hasBank        a bank account is among them (the invoice templates need one)
 */
export async function paymentDetails(settings = null) {
  const s = settings ?? await getWhatsAppSettings()
  const ids = s.paymentDetails.accountIds
  let accounts = []
  if (ids.length) {
    await connectDB()
    const rows = await MoneyAccount.find({ _id: { $in: ids }, status: 'ACTIVE' })
      .select('name type bankName branchName routingNumber swiftCode accountName accountNumber mfsProvider walletType').lean()
    const byId = new Map(rows.map(r => [String(r._id), r]))
    accounts = ids.map(id => byId.get(id)).filter(Boolean)
  }
  const banks = accounts.filter(a => a.type === 'BANK_CURRENT' || a.type === 'BANK_SAVINGS')
  const others = accounts.filter(a => !banks.includes(a))
  // Banks one block each; wallets together after them. Never more than one blank line.
  const templateBlock = [
    ...banks.map(a => accountTemplateLines(a).join('\n')),
    others.flatMap(accountTemplateLines).join('\n'),
  ].filter(Boolean).join('\n\n')
  const note = s.paymentDetails.note || ''
  return {
    blocks: accounts.map(accountBlock),
    templateBlock,
    hasBank: banks.length > 0,
    note,
    configured: accounts.length > 0 || !!note,
  }
}

/** What the templates are submitted with (and compared against). */
export async function templateContext(settings = null) {
  const s = settings ?? await getWhatsAppSettings()
  const [pd, company] = await Promise.all([paymentDetails(s), getCompanyProfile()])
  return {
    prefix: s.templatePrefix,
    language: s.language,
    baseUrl: appBaseUrl(),
    bankBlock: pd.templateBlock,
    hasBank: pd.hasBank,
    companyName: (company.name || 'Enfinito').replace(/\s+/g, ' ').trim(),
  }
}

// ─── What the page shows ─────────────────────────────────────────────────────

async function companyForPrint() {
  const c = await getCompanyProfile()
  return { name: c.name || '', address: c.address || '', phone: c.phone || '', email: c.email || '', website: c.website || '', bin: c.bin || '', tin: c.tin || '' }
}

// Staff-only payment fields (as the client portal leaves them out).
const PAYMENT_FIELDS = 'paymentDate createdAt paymentMethod amount settledAmount vdsAmount tdsAmount customerPaid currency transactionId'

async function invoiceView(link) {
  // Drafts are never shown — except Envo / NCOM bills, which stay DRAFT here until the
  // customer pays them in the product: the bill we sent them is that draft.
  const invoice = await Invoice.findOne({
    _id: link.refId,
    $or: [{ status: { $ne: 'DRAFT' } }, { envoId: { $ne: null } }, { ncomId: { $ne: null } }],
  })
    .populate({ path: 'clientId', select: 'company clientCode designation address city country userId bin vatNumber', populate: { path: 'userId', select: 'name phone' } })
    .populate({ path: 'projectId', select: 'name projectCode venture category clientId' })
    .populate({ path: 'projectIds', select: 'name projectCode venture category clientId' })
  if (!invoice) return null
  const json = invoice.toJSON()
  // Same as the client portal: a project of another client is never shown.
  const own = (p) => p && typeof p === 'object' && String(p.clientId) === String(invoice.clientId?._id ?? invoice.clientId)
  json.projectId = own(json.projectId) ? json.projectId : null
  json.projectIds = (json.projectIds ?? []).filter(own)
  for (const k of ['createdBy', 'outputVatEntryId', 'envoId', 'ncomId', 'unit']) delete json[k]

  const [payments, company, paySettings, settings] = await Promise.all([
    ProjectPayment.find({ invoiceId: invoice._id, status: 'CONFIRMED' }).select(PAYMENT_FIELDS)
      .sort({ paymentDate: -1 }).populate('transactionId', 'txnId').lean(),
    companyForPrint(),
    getPaySettings(),
    getWhatsAppSettings(),
  ])

  const plain = invoice.toObject()
  const product = productOwning(plain)
  const reason = notPayableReason(plain)
  let pay = null
  if (payReady(paySettings) && !reason) {
    const amount = await amountPayableOnline(plain)
    if (amount > 0) {
      const pl = await getOrCreateLink(plain, null)
      pay = { url: payUrl(pl.token), amount }
    }
  }
  const due = Math.max(0, (Number(plain.total) || 0) - (Number(plain.paidAmount) || 0))
  const details = due > 0.005 && !reason ? await paymentDetails(settings) : null

  const productDue = product && plain.status !== 'CANCELLED' && due > 0.005
  // An unpaid product bill is a DRAFT only in the CRM's books; to the customer it is due.
  if (product && json.status === 'DRAFT') json.status = 'SENT'
  return {
    kind: 'INVOICE',
    invoice: json,
    payments: payments.map(p => ({ ...p, _id: undefined, id: String(p._id) })),
    company,
    pay,
    paymentDetails: details?.configured ? { blocks: details.blocks, note: details.note } : null,
    // Envo / NCOM: paid inside the product, never to the bank or here.
    productPay: productDue
      ? { label: product.label, amount: due, url: product.billPayUrl ? product.billPayUrl.replace('{{1}}', String(plain[product.idField])) : product.billingUrl }
      : null,
  }
}

async function quotationView(link) {
  const q = await Quotation.findById(link.refId)
    .populate({ path: 'clientId', select: 'bin' })
  if (!q) return null
  const j = q.toJSON()
  const keep = [
    'id', 'quotationNumber', 'status', 'issueDate', 'validUntil', 'sentAt', 'acceptedAt',
    'recipientName', 'recipientCompany', 'recipientEmail', 'recipientPhone', 'recipientAddress',
    'items', 'subtotal', 'taxRate', 'taxAmount', 'discount', 'total', 'currency',
    'vatTreatment', 'taxableValue', 'vatAmount', 'sdAmount', 'serviceCode', 'notes', 'terms', 'itemPriceOnly',
  ]
  const quotation = Object.fromEntries(keep.map(k => [k, j[k] ?? null]))
  const bin = j.sourceType === 'CLIENT' ? j.clientId?.bin : null
  quotation.buyerBin = bin && !String(bin).includes('••') ? bin : null
  const [company, config] = await Promise.all([companyForPrint(), getConfig()])
  return {
    kind: 'QUOTATION',
    quotation,
    company,
    ventures: (config.ventures ?? []).map(v => ({ id: v.id, label: v.label })),
  }
}

/** The page's data for a link, or null when the document is gone (or a draft invoice). */
export async function publicDocumentView(link) {
  await connectDB()
  return link.kind === 'INVOICE' ? invoiceView(link) : quotationView(link)
}

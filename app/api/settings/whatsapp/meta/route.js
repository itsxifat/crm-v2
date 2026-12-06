export const dynamic = 'force-dynamic'
import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { z } from 'zod'
import { authOptions } from '@/lib/auth'
import connectDB from '@/lib/mongodb'
import { MoneyAccount, WhatsAppMessage } from '@/models'
import { logActivity } from '@/lib/logActivity'
import { appBaseUrl } from '@/lib/mailer'
import { MFS_PROVIDER_LABELS, accountTypeLabel } from '@/lib/finance/constants'
import { getWhatsAppSettings, saveWhatsAppSettings, maskWhatsAppSettings, whatsAppReady, SECRET_MASK } from '@/lib/whatsapp/settings'
import { invalidateTemplateStatuses } from '@/lib/whatsapp/outbox'

const forbidden = () => NextResponse.json({ error: 'Forbidden' }, { status: 403 })
const id24 = z.string().regex(/^[a-f0-9]{24}$/i)

const bodySchema = z.object({
  enabled:        z.boolean().optional(),
  phoneNumberId:  z.string().trim().regex(/^\d{0,30}$/, 'The phone number ID is a number (WhatsApp → API Setup)').optional(),
  wabaId:         z.string().trim().regex(/^\d{0,30}$/, 'The WhatsApp Business account ID is a number (WhatsApp → API Setup)').optional(),
  accessToken:    z.string().trim().max(1000).optional(),
  appSecret:      z.string().trim().max(200).optional(),
  apiVersion:     z.string().trim().regex(/^v\d{2}\.\d$/, 'Write the version like v26.0').optional(),
  templatePrefix: z.string().trim().regex(/^[a-z][a-z0-9_]{0,40}$/, 'Lowercase letters, digits and _ only').optional(),
  language:       z.string().trim().regex(/^[a-z]{2}(_[A-Z]{2})?$/).optional(),
  regenerateVerifyToken: z.boolean().optional(),
  auto: z.object({
    invoiceOnIssue:  z.boolean().optional(),
    quotationOnSend: z.boolean().optional(),
    paymentReceived: z.boolean().optional(),
    invoicePaid:     z.boolean().optional(),
    clientPortal:    z.boolean().optional(),
    team:            z.boolean().optional(),
    products:        z.boolean().optional(),
  }).strict().optional(),
  reminders: z.object({
    enabled:      z.boolean().optional(),
    daysBefore:   z.number().int().min(0).max(30).optional(),
    onDueDate:    z.boolean().optional(),
    overdueEvery: z.number().int().min(0).max(30).optional(),
    overdueMax:   z.number().int().min(0).max(10).optional(),
    hour:         z.number().int().min(0).max(20).optional(),
  }).strict().optional(),
  paymentDetails: z.object({
    accountIds: z.array(id24).max(10).optional(),
    note:       z.string().max(300).optional(),
  }).strict().optional(),
}).strict()

async function view(settings) {
  await connectDB()
  const [accounts, counts] = await Promise.all([
    MoneyAccount.find({ status: 'ACTIVE', type: { $in: ['BANK_CURRENT', 'BANK_SAVINGS', 'MFS'] } })
      .select('name type bankName branchName accountName accountNumber last4 mfsProvider walletType currency').sort({ type: 1, name: 1 }).lean(),
    WhatsAppMessage.aggregate([
      { $match: { direction: 'OUT', createdAt: { $gte: new Date(Date.now() - 30 * 86_400_000) } } },
      { $group: { _id: '$status', n: { $sum: 1 } } },
    ]),
  ])
  return {
    settings: maskWhatsAppSettings(settings),
    ready: whatsAppReady(settings),
    webhookUrl: `${appBaseUrl()}/api/webhooks/whatsapp`,
    docBaseUrl: `${appBaseUrl()}/doc/`,
    accounts: accounts.map(a => ({
      id: String(a._id),
      name: a.name,
      type: a.type,
      typeLabel: a.type === 'MFS' ? (MFS_PROVIDER_LABELS[a.mfsProvider] ?? 'Mobile wallet') : accountTypeLabel(a.type),
      detail: a.type === 'MFS'
        ? [a.accountNumber, a.walletType && a.walletType.toLowerCase()].filter(Boolean).join(' · ')
        : [a.bankName, a.accountNumber ? `A/C ${a.accountNumber}` : a.last4 ? `…${a.last4}` : null, a.branchName].filter(Boolean).join(' · '),
      // What the templates still need, named as Finance → Money accounts labels it.
      missing: a.type === 'MFS'
        ? (a.accountNumber ? [] : ['wallet number'])
        : [[a.bankName, 'bank name'], [a.accountName, 'account title'], [a.accountNumber, 'account number']].filter(([v]) => !v).map(([, l]) => l),
      complete: a.type === 'MFS' ? !!a.accountNumber : !!(a.bankName && a.accountName && a.accountNumber),
      currency: a.currency,
    })),
    last30: Object.fromEntries(counts.map(c => [c._id, c.n])),
  }
}

// GET /api/settings/whatsapp/meta — the WhatsApp Business (Meta) connection, masked.
export async function GET() {
  try {
    const session = await getServerSession(authOptions)
    if (!session || session.user.role !== 'SUPER_ADMIN') return forbidden()
    return NextResponse.json({ data: await view(await getWhatsAppSettings()) })
  } catch (err) {
    console.error('[GET /api/settings/whatsapp/meta]', err)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}

// PUT /api/settings/whatsapp/meta — save a patch. Secrets: '••••••••' keeps, '' removes.
export async function PUT(request) {
  try {
    const session = await getServerSession(authOptions)
    if (!session || session.user.role !== 'SUPER_ADMIN') return forbidden()
    let raw
    try { raw = await request.json() } catch { return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 }) }
    const parsed = bodySchema.safeParse(raw ?? {})
    if (!parsed.success) {
      const first = parsed.error.issues[0]
      return NextResponse.json({ error: first?.message && !first.message.startsWith('Invalid') ? first.message : `Check ${first?.path?.join('.') || 'the form'}` }, { status: 422 })
    }
    const patch = parsed.data
    if (patch.enabled) {
      const cur = await getWhatsAppSettings()
      const token = patch.accessToken === undefined || patch.accessToken === SECRET_MASK ? cur.accessToken : patch.accessToken
      const pid = patch.phoneNumberId ?? cur.phoneNumberId
      if (!token || !pid) return NextResponse.json({ error: 'Enter the phone number ID and the access token before switching WhatsApp on.' }, { status: 422 })
    }
    let saved
    try {
      saved = await saveWhatsAppSettings(patch)
    } catch (err) {
      if (/ENCRYPTION_MASTER_KEY/.test(err?.message ?? '')) return NextResponse.json({ error: 'The server has no ENCRYPTION_MASTER_KEY, so secrets cannot be saved.' }, { status: 500 })
      throw err
    }
    invalidateTemplateStatuses()
    const changed = Object.keys(patch).map(k => (['accessToken', 'appSecret'].includes(k) ? `${k} (secret)` : k))
    logActivity({ userId: session.user.id, userRole: session.user.role, action: 'UPDATE', entity: 'SETTINGS', entityId: 'whatsapp_meta', changes: JSON.stringify({ changed }), request })
    return NextResponse.json({ data: await view(saved) })
  } catch (err) {
    console.error('[PUT /api/settings/whatsapp/meta]', err)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}

export const dynamic = 'force-dynamic'
import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { z } from 'zod'
import { authOptions } from '@/lib/auth'
import { requirePerm, canDo } from '@/lib/rbac'
import { isValidObjectId } from '@/lib/objectId'
import { isMaskedValue } from '@/lib/pii'
import { logActivity } from '@/lib/logActivity'
import { hit } from '@/lib/rateLimit'
import { sendBillingMessage } from '@/lib/whatsapp/billing'
import { messageJson } from '@/lib/whatsapp/view'

const INVOICE_KINDS = [
  'INVOICE', 'PAYMENT_DETAILS', 'DUE_REMINDER', 'OVERDUE_REMINDER', 'SLIP_RECEIVED', 'INVOICE_PAID',
  // Envo / NCOM bills (staff: Send bill, Send reminder)
  'ENVO_BILL', 'ENVO_BILL_REMINDER', 'NCOM_BILL', 'NCOM_BILL_REMINDER',
]

const bodySchema = z.object({
  kind:        z.enum(['QUOTATION', ...INVOICE_KINDS]),
  invoiceId:   z.string().optional(),
  quotationId: z.string().optional(),
  to:          z.string().trim().max(40).optional().nullable(),
}).strict()

// POST /api/whatsapp/send — { kind, invoiceId | quotationId, to? }
// Sends one billing message on WhatsApp now. `to` defaults to the client's number.
// 201 with the message (status SENT, or FAILED with Meta's reason).
export async function POST(request) {
  try {
    const session = await getServerSession(authOptions)
    if (!session) return NextResponse.json({ error: 'Unauthorised' }, { status: 401 })
    let raw
    try { raw = await request.json() } catch { return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 }) }
    const parsed = bodySchema.safeParse(raw ?? {})
    if (!parsed.success) return NextResponse.json({ error: 'Invalid request' }, { status: 422 })
    const { kind, invoiceId, quotationId } = parsed.data
    const isQuotation = kind === 'QUOTATION'
    const id = isQuotation ? quotationId : invoiceId
    if (!id || !isValidObjectId(id)) return NextResponse.json({ error: isQuotation ? 'quotationId is required' : 'invoiceId is required' }, { status: 400 })
    const denied = requirePerm(session, isQuotation ? 'sales.quotations.update' : 'sales.invoices.send')
    if (denied) return denied

    const rl = hit(`wa:send:${session.user.id}`, 30, 60_000)
    if (!rl.ok) return NextResponse.json({ error: 'Too many messages at once. Wait a moment.' }, { status: 429 })

    // A masked prefill (staff without pii.contact.view) means "the client's own number".
    let to = parsed.data.to || null
    if (to && isMaskedValue(to)) to = null

    let row
    try {
      row = await sendBillingMessage({
        kind, invoiceId: isQuotation ? null : id, quotationId: isQuotation ? id : null, to,
        userId: session.user.id, userName: session.user.name ?? session.user.email ?? null,
      })
    } catch (err) {
      if (err?.status) return NextResponse.json({ error: err.message }, { status: err.status })
      throw err
    }

    logActivity({
      userId: session.user.id, userRole: session.user.role, action: 'SEND', entity: 'WHATSAPP',
      entityId: String(row._id),
      changes: JSON.stringify({ kind, [isQuotation ? 'quotationId' : 'invoiceId']: id, to: row.to, status: row.status }),
      request,
    })
    const data = messageJson(row, { seeContact: canDo(session, 'pii.contact.view') })
    if (row.status === 'FAILED') return NextResponse.json({ error: row.error?.message || 'WhatsApp did not take the message', data }, { status: 502 })
    return NextResponse.json({ data }, { status: 201 })
  } catch (err) {
    console.error('[POST /api/whatsapp/send]', err)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}

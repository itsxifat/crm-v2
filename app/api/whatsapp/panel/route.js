export const dynamic = 'force-dynamic'
import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { requirePerm, canDo } from '@/lib/rbac'
import { isValidObjectId } from '@/lib/objectId'
import { whatsappPanel } from '@/lib/whatsapp/billing'

// GET /api/whatsapp/panel?invoiceId=… | ?quotationId=…
// The WhatsApp card of an invoice / quotation: messages staff can send now (with
// their text), who they go to, the history and the automatic messages.
export async function GET(request) {
  try {
    const session = await getServerSession(authOptions)
    const sp = new URL(request.url).searchParams
    const invoiceId = sp.get('invoiceId')
    const quotationId = sp.get('quotationId')
    const id = invoiceId || quotationId
    if (!id || !isValidObjectId(id)) return NextResponse.json({ error: 'invoiceId or quotationId is required' }, { status: 400 })
    const denied = requirePerm(session, invoiceId ? 'sales.invoices.view' : 'sales.quotations.view')
    if (denied) return denied
    const data = await whatsappPanel({
      invoiceId: invoiceId || null,
      quotationId: invoiceId ? null : quotationId,
      seeContact: canDo(session, 'pii.contact.view'),
    })
    return NextResponse.json({
      data: {
        ...data,
        canSend: canDo(session, invoiceId ? 'sales.invoices.send' : 'sales.quotations.update'),
        canSetUp: session.user.role === 'SUPER_ADMIN',
      },
    })
  } catch (err) {
    console.error('[GET /api/whatsapp/panel]', err)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}

export const dynamic = 'force-dynamic'
import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import connectDB from '@/lib/mongodb'
import { Quotation, Lead, LeadActivity } from '@/models'
import { createNotification } from '@/lib/createNotification'
import { logActivity } from '@/lib/logActivity'
import { requirePerm } from '@/lib/rbac'
import { isValidObjectId } from '@/lib/objectId'
import { QUOTATION_POPULATE, quotationJSON } from '../../_lib/server'

const STATUSES = ['DRAFT', 'SENT', 'ACCEPTED', 'REJECTED']

const TRANSITIONS = {
  DRAFT:    ['SENT'],
  SENT:     ['ACCEPTED', 'REJECTED'],
  ACCEPTED: [],
  REJECTED: ['DRAFT'],
}

// PATCH /api/quotations/[id]/status
export async function PATCH(request, { params }) {
  try {
    const session = await getServerSession(authOptions)
    const denied = requirePerm(session, 'sales.quotations.update')
    if (denied) return denied

    let body
    try { body = await request.json() } catch { return NextResponse.json({ error: 'Invalid request body' }, { status: 400 }) }
    const status = body?.status
    if (!STATUSES.includes(status))
      return NextResponse.json({ error: 'Validation failed', details: { formErrors: [], fieldErrors: { status: [`Status must be one of ${STATUSES.join(', ')}`] } } }, { status: 422 })

    // Accepting / rejecting a quotation is an approval decision
    if (status === 'ACCEPTED' || status === 'REJECTED') {
      const notApprover = requirePerm(session, 'sales.quotations.approve')
      if (notApprover) return notApprover
    }

    if (!isValidObjectId(params.id)) return NextResponse.json({ error: 'Not found' }, { status: 404 })
    await connectDB()

    const current = await Quotation.findById(params.id).lean()
    if (!current) return NextResponse.json({ error: 'Not found' }, { status: 404 })

    const allowed = TRANSITIONS[current.status] ?? []
    if (!allowed.includes(status))
      return NextResponse.json({ error: `Cannot transition from ${current.status} to ${status}` }, { status: 409 })

    const update = { status }
    if (status === 'SENT'     && !current.sentAt)     update.sentAt     = new Date()
    if (status === 'ACCEPTED' && !current.acceptedAt) update.acceptedAt = new Date()
    if (status === 'REJECTED' && !current.rejectedAt) update.rejectedAt = new Date()
    if (status === 'DRAFT')                           { update.sentAt = null; update.acceptedAt = null; update.rejectedAt = null }

    // Conditional on the status we validated against, so a repeated or
    // concurrent request can't apply the same transition twice.
    const q = await Quotation.findOneAndUpdate(
      { _id: current._id, status: current.status },
      { $set: update },
      { new: true },
    )
    if (!q) return NextResponse.json({ error: 'Quotation status has changed; reload and try again' }, { status: 409 })

    logActivity({
      userId:   session.user.id,
      userRole: session.user.role,
      action:   'STATUS_CHANGE',
      entity:   'QUOTATION',
      entityId: q._id.toString(),
      changes:  JSON.stringify({ quotationNumber: q.quotationNumber, from: current.status, to: status }),
      request,
    })

    // Marked sent: the quotation goes to the client on WhatsApp, when that is set up.
    if (status === 'SENT') {
      import('@/lib/whatsapp/billing')
        .then(({ onQuotationSent }) => onQuotationSent(q))
        .catch(err => console.error('[PATCH /api/quotations/:id/status] WhatsApp notice failed', err))
    }

    // When a lead-sourced quotation is sent, advance the lead to PROPOSAL_SENT.
    // Only advance from earlier stages so we never regress a lead already in
    // NEGOTIATION / WON / LOST.
    if (status === 'SENT' && q.sourceType === 'LEAD' && q.leadId) {
      const lead = await Lead.findById(q.leadId)
      if (lead && ['NEW', 'CONTACTED'].includes(lead.status)) {
        const before = lead.status
        lead.status = 'PROPOSAL_SENT'
        await lead.save()

        await new LeadActivity({
          leadId:        lead._id,
          type:          'update',
          note:          `Status: ${before} → PROPOSAL_SENT (quotation ${q.quotationNumber} sent)`,
          createdById:   session.user.id,
          createdByName: session.user.name ?? session.user.email ?? 'Unknown',
        }).save()

        logActivity({
          userId:   session.user.id,
          userRole: session.user.role,
          action:   'STATUS_CHANGE',
          entity:   'LEAD',
          entityId: lead._id.toString(),
          changes:  `Status: ${before} → PROPOSAL_SENT (quotation ${q.quotationNumber} sent)`,
          request,
        })
      }
    }

    // Notify creator if changed by someone else
    if (q.createdBy && q.createdBy.toString() !== session.user.id) {
      const msgs = {
        SENT:     `Quotation ${q.quotationNumber} has been sent.`,
        ACCEPTED: `Quotation ${q.quotationNumber} was accepted!`,
        REJECTED: `Quotation ${q.quotationNumber} was rejected.`,
        DRAFT:    `Quotation ${q.quotationNumber} was reverted to draft.`,
      }
      await createNotification({
        userId:  q.createdBy.toString(),
        title:   `Quotation ${status.toLowerCase()}`,
        message: msgs[status] ?? `Quotation ${q.quotationNumber} status changed to ${status}.`,
        type:    'QUOTATION',
        link:    `/admin/quotations/${q._id}`,
      })
    }

    await q.populate(QUOTATION_POPULATE)
    return NextResponse.json({ data: quotationJSON(session, q) })
  } catch (err) {
    console.error('[PATCH /api/quotations/[id]/status]', err)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}

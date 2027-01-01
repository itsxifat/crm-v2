export const dynamic = 'force-dynamic'
import { SupportTicket } from '@/models'
import { readBody } from '@/lib/mobile/http'
import { ticketRoute } from '@/lib/support/http'
import { openTicket, rightsOn } from '@/lib/support/access'
import { changeTicket, markSeen } from '@/lib/support/service'
import { teamTicket } from '@/lib/support/serialize'
import { logActivity } from '@/lib/logActivity'

const fresh = async (id, session) => {
  const ticket = await SupportTicket.findById(id)
  return teamTicket(ticket, await rightsOn(session, ticket), session)
}

// GET /api/support/tickets/[id] — the whole ticket, for staff and the partners on it.
export const GET = ticketRoute('GET /api/support/tickets/[id]', async ({ session, params }) => {
  const { ticket, rights } = await openTicket(session, params.id)
  const data = await teamTicket(ticket, rights, session)
  await markSeen(ticket._id, session.user.id)
  return { data }
})

// PATCH /api/support/tickets/[id] — { status?, urgency? }
export const PATCH = ticketRoute('PATCH /api/support/tickets/[id]', async ({ request, session, params }) => {
  const { ticket, rights } = await openTicket(session, params.id)
  const { status, urgency } = await readBody(request) ?? {}
  await changeTicket({ ticket, session, rights, status, urgency })
  logActivity({ userId: session.user.id, userRole: session.user.role, action: 'UPDATE', entity: 'SUPPORT_TICKET', entityId: params.id, changes: JSON.stringify({ number: ticket.number, status, urgency }), request })
  return { data: await fresh(ticket._id, session) }
})

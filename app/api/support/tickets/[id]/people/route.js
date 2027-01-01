export const dynamic = 'force-dynamic'
import { readBody } from '@/lib/mobile/http'
import { ticketRoute } from '@/lib/support/http'
import { openTicket } from '@/lib/support/access'
import { assignPeople, removePerson } from '@/lib/support/service'
import { logActivity } from '@/lib/logActivity'

const log = (session, request, ticket, changes) => logActivity({ userId: session.user.id, userRole: session.user.role, action: 'UPDATE', entity: 'SUPPORT_TICKET', entityId: String(ticket._id), changes: JSON.stringify({ number: ticket.number, ...changes }), request })

// POST /api/support/tickets/[id]/people — { people: [{ kind, id }], task?, dueDate? }
export const POST = ticketRoute('POST /api/support/tickets/[id]/people', async ({ request, session, params }) => {
  const { ticket } = await openTicket(session, params.id, 'manage')
  const { people, task, dueDate } = await readBody(request) ?? {}
  await assignPeople({ ticket, session, picked: people, task, dueDate })
  log(session, request, ticket, { assigned: people, task })
  return { ok: true }
})

// DELETE /api/support/tickets/[id]/people?userId= — take someone off it, with their open work.
export const DELETE = ticketRoute('DELETE /api/support/tickets/[id]/people', async ({ request, session, params }) => {
  const { ticket } = await openTicket(session, params.id, 'manage')
  const userId = new URL(request.url).searchParams.get('userId')
  await removePerson({ ticket, session, userId })
  log(session, request, ticket, { removed: userId })
  return { ok: true }
})

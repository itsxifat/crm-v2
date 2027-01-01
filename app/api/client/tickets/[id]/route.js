export const dynamic = 'force-dynamic'
import { SupportTicket } from '@/models'
import { readBody } from '@/lib/mobile/http'
import { ticketRoute } from '@/lib/support/http'
import { TicketError, openClientTicket } from '@/lib/support/access'
import { markSeen, resolveByClient } from '@/lib/support/service'
import { clientTicket } from '@/lib/support/serialize'

// GET /api/client/tickets/[id] — the conversation as the customer sees it.
export const GET = ticketRoute('GET /api/client/tickets/[id]', async ({ session, params }) => {
  const ticket = await openClientTicket(session, params.id)
  const data = await clientTicket(ticket, session)
  await markSeen(ticket._id, session.user.id)
  return { data }
})

// PATCH /api/client/tickets/[id] — { status: 'RESOLVED' }: the customer says it is solved.
// Writing again opens it again.
export const PATCH = ticketRoute('PATCH /api/client/tickets/[id]', async ({ request, session, params }) => {
  const ticket = await openClientTicket(session, params.id)
  if ((await readBody(request))?.status !== 'RESOLVED') throw new TicketError('Unknown status')
  await resolveByClient({ ticket, session })
  return { data: await clientTicket(await SupportTicket.findById(ticket._id), session) }
})

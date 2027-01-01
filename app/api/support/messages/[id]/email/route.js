export const dynamic = 'force-dynamic'
import { TicketMessage } from '@/models'
import { isValidObjectId } from '@/lib/objectId'
import { hit } from '@/lib/rateLimit'
import { ticketRoute } from '@/lib/support/http'
import { TicketError, openTicket } from '@/lib/support/access'
import { emailReply } from '@/lib/support/service'

// POST /api/support/messages/[id]/email — email a reply to the customer, now or again.
export const POST = ticketRoute('POST /api/support/messages/[id]/email', async ({ session, params }) => {
  const message = isValidObjectId(params.id) ? await TicketMessage.findOne({ _id: params.id, kind: 'MESSAGE', side: 'TEAM' }).lean() : null
  if (!message) throw new TicketError('Message not found', 404)
  const { ticket, rights } = await openTicket(session, message.ticketId, 'reply')
  if (!rights.staff) throw new TicketError('Only our own staff can email the customer', 403)
  if (!hit(`ticket-email:${params.id}`, 3, 10 * 60_000).ok) throw new TicketError('This message was emailed a moment ago. Wait a few minutes', 429)
  await emailReply(ticket, message)
  const after = await TicketMessage.findById(message._id).select('email').lean()
  return { data: { state: after.email.state, error: after.email.error ?? null, at: after.email.at, people: after.email.to?.length ?? 0 } }
})

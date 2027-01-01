export const dynamic = 'force-dynamic'
import { hit } from '@/lib/rateLimit'
import { ticketRoute, readForm } from '@/lib/support/http'
import { TicketError, openClientTicket } from '@/lib/support/access'
import { addMessage } from '@/lib/support/service'
import { filesOf } from '@/lib/support/files'

// POST /api/client/tickets/[id]/messages — a form: body, files
export const POST = ticketRoute('POST /api/client/tickets/[id]/messages', async ({ request, session, params }) => {
  const ticket = await openClientTicket(session, params.id)
  if (!hit(`ticket-message:${session.user.id}`, 30, 10 * 60_000).ok) throw new TicketError('That is a lot of messages at once. Wait a few minutes', 429)
  const form = await readForm(request)
  const { files, error } = filesOf(form)
  if (error) throw new TicketError(error)
  const message = await addMessage({ ticket, session, side: 'CLIENT', body: form.get('body'), files })
  return { data: { id: String(message._id) } }
})

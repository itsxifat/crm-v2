export const dynamic = 'force-dynamic'
import { hit } from '@/lib/rateLimit'
import { ticketRoute, readForm } from '@/lib/support/http'
import { TicketError, openTicket } from '@/lib/support/access'
import { addMessage } from '@/lib/support/service'
import { filesOf } from '@/lib/support/files'

// POST /api/support/tickets/[id]/messages — a form: kind (MESSAGE | NOTE), body, files,
// status (what the ticket becomes; staff only), email=1 (also email the customer; staff only)
export const POST = ticketRoute('POST /api/support/tickets/[id]/messages', async ({ request, session, params }) => {
  const { ticket, rights } = await openTicket(session, params.id, 'reply')
  if (!hit(`ticket-message:${session.user.id}`, 60, 10 * 60_000).ok) throw new TicketError('That is a lot of messages at once. Wait a few minutes', 429)
  const form = await readForm(request)
  const { files, error } = filesOf(form)
  if (error) throw new TicketError(error)
  const message = await addMessage({
    ticket, session, side: 'TEAM', person: rights.person, files, body: form.get('body'),
    kind: form.get('kind') === 'NOTE' ? 'NOTE' : 'MESSAGE',
    status: rights.status ? form.get('status') || null : null,
    email: rights.staff && form.get('email') === '1',
  })
  return { data: { id: String(message._id) } }
})

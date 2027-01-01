export const dynamic = 'force-dynamic'
import { readBody } from '@/lib/mobile/http'
import { ticketRoute } from '@/lib/support/http'
import { openTicket } from '@/lib/support/access'
import { addTask } from '@/lib/support/service'

// POST /api/support/tickets/[id]/tasks — { userId, title, dueDate? }: work for someone on it.
export const POST = ticketRoute('POST /api/support/tickets/[id]/tasks', async ({ request, session, params }) => {
  const { ticket } = await openTicket(session, params.id, 'manage')
  const { userId, title, dueDate } = await readBody(request) ?? {}
  await addTask({ ticket, session, userId, title, dueDate })
  return { ok: true }
})

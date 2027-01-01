export const dynamic = 'force-dynamic'
import { TicketTask } from '@/models'
import { isValidObjectId } from '@/lib/objectId'
import { readBody } from '@/lib/mobile/http'
import { ticketRoute } from '@/lib/support/http'
import { TicketError, openTicket } from '@/lib/support/access'
import { changeTask } from '@/lib/support/service'

async function load(session, id) {
  const task = isValidObjectId(id) ? await TicketTask.findById(id).lean() : null
  if (!task) throw new TicketError('That work was not found', 404)
  return { task, ...await openTicket(session, task.ticketId) }
}

// PATCH /api/support/tasks/[id] — { status?, title?, dueDate? } or { rating: 1–5 }
export const PATCH = ticketRoute('PATCH /api/support/tasks/[id]', async ({ request, session, params }) => {
  const ctx = await load(session, params.id)
  const { status, title, dueDate, rating } = await readBody(request) ?? {}
  await changeTask({ ...ctx, session, status, title, dueDate, rating })
  return { ok: true }
})

export const DELETE = ticketRoute('DELETE /api/support/tasks/[id]', async ({ session, params }) => {
  await changeTask({ ...await load(session, params.id), session, remove: true })
  return { ok: true }
})

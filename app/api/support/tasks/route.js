export const dynamic = 'force-dynamic'
import { SupportTicket, TicketTask } from '@/models'
import { ticketRoute } from '@/lib/support/http'
import { TicketError, isPartner, isStaff, ticketScope } from '@/lib/support/access'
import { metaOf, pageOf, taskCounts, taskFilter, taskStatus } from '@/lib/support/query'
import { teamRows } from '@/lib/support/serialize'

// GET /api/support/tasks — work on tickets, soonest due first. ?status=ACTIVE|LATE|DONE|ALL
// &who=me &userId= &search= &startDate= &endDate= (due date) &page= &limit=
export const GET = ticketRoute('GET /api/support/tasks', async ({ request, session }) => {
  if (!isStaff(session) && !isPartner(session)) throw new TicketError('Unauthorised', 401)
  const params = new URL(request.url).searchParams
  const filter = await taskFilter(params, { scope: await ticketScope(session), userId: session.user.id })
  const page   = pageOf(params)
  const status = params.get('status') || 'ACTIVE'
  const where  = { $and: [filter, taskStatus(status)] }
  const [rows, total, counts] = await Promise.all([
    TicketTask.aggregate([
      { $match: TicketTask.find(where).cast(TicketTask) },
      // Work without a date comes after the dated; finished work newest first.
      { $addFields: { undated: { $cond: [{ $ifNull: ['$dueDate', false] }, 0, 1] } } },
      { $sort: status === 'DONE' ? { doneAt: -1, _id: -1 } : { undated: 1, dueDate: 1, _id: 1 } },
      { $skip: page.skip }, { $limit: page.limit },
    ]),
    TicketTask.countDocuments(where),
    taskCounts(filter),
  ])
  const tickets = await SupportTicket.find({ _id: { $in: rows.map(r => r.ticketId) } }).lean()
  const byId = new Map((await teamRows(tickets, session)).map(t => [t.id, t]))
  const uid  = String(session.user.id)
  return {
    data: rows.map(r => {
      const t = byId.get(String(r.ticketId)), p = t?.people.find(x => x.userId === String(r.userId))
      return {
        id: String(r._id), title: r.title, status: r.status, dueDate: r.dueDate ?? null, doneAt: r.doneAt ?? null, createdAt: r.createdAt,
        person: { userId: String(r.userId), name: p?.name ?? 'No longer on the ticket', kind: p?.kind ?? null }, mine: String(r.userId) === uid,
        ticket: t ? { id: t.id, number: t.number, subject: t.subject, urgency: t.urgency, status: t.status, client: t.client, about: t.about } : null,
      }
    }),
    meta: metaOf(page, total), counts,
  }
})

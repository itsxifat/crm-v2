export const dynamic = 'force-dynamic'
import { SupportTicket } from '@/models'
import { resolveActiveClient } from '@/lib/clientAccess'
import { hit } from '@/lib/rateLimit'
import { ticketRoute, readForm } from '@/lib/support/http'
import { TicketError } from '@/lib/support/access'
import { createTicket } from '@/lib/support/service'
import { filesOf } from '@/lib/support/files'
import { metaOf, pageOf, rangeOf, statusCounts, statusFilter, ticketSearch } from '@/lib/support/query'
import { isValidObjectId } from '@/lib/objectId'
import { clientRows } from '@/lib/support/serialize'

async function company(session) {
  if (session.user.role !== 'CLIENT') throw new TicketError('Unauthorised', 401)
  const { client, error } = await resolveActiveClient(session)
  if (error === 'SELECT_COMPANY') throw new TicketError('Choose which company you are here for first', 409)
  return client ?? null
}

// GET /api/client/tickets — the company's tickets. ?status=ACTIVE|RESOLVED|ALL &search=
// &startDate= &endDate= (the day it was opened) &projectId= &page= &limit=
export const GET = ticketRoute('GET /api/client/tickets', async ({ request, session }) => {
  const client = await company(session)
  const params = new URL(request.url).searchParams
  const page   = pageOf(params)
  if (!client) return { data: [], meta: metaOf(page, 0), counts: { ACTIVE: 0, RESOLVED: 0, ALL: 0 } }
  const and = [{ clientId: client._id }]
  // Names of the people working on it are ours: the customer's search leaves them out.
  const search = await ticketSearch(params.get('search'), { customer: false })
  if (search) and.push(search)
  if (isValidObjectId(params.get('projectId'))) and.push({ projectId: params.get('projectId') })
  const range = rangeOf(params)
  if (range) and.push({ createdAt: range })
  const filter = { $and: and }, where = { $and: [filter, statusFilter(params.get('status') || 'ALL')] }
  const [rows, total, counts] = await Promise.all([
    SupportTicket.find(where).sort({ lastMessageAt: -1, _id: -1 }).skip(page.skip).limit(page.limit).lean(),
    SupportTicket.countDocuments(where),
    statusCounts(filter),
  ])
  return { data: await clientRows(rows, session), meta: metaOf(page, total), counts: { ACTIVE: counts.ACTIVE, RESOLVED: counts.RESOLVED, ALL: counts.ALL } }
})

// POST /api/client/tickets — a form: about ('' | project:<id> | product:<id>), subject, urgency, body, files
export const POST = ticketRoute('POST /api/client/tickets', async ({ request, session }) => {
  const client = await company(session)
  if (!client) throw new TicketError('Your account is not linked to a company yet. Please contact us', 409)
  if (!hit(`ticket-new:${session.user.id}`, 10, 60 * 60_000).ok) throw new TicketError('You opened several tickets in the last hour. Add to one of those, or wait a little', 429)
  const form = await readForm(request)
  const { files, error } = filesOf(form)
  if (error) throw new TicketError(error)
  const ticket = await createTicket({ session, clientId: client._id, files, about: form.get('about'), subject: form.get('subject'), urgency: form.get('urgency'), body: form.get('body') })
  return { data: { id: String(ticket._id), number: ticket.number } }
})

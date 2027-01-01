export const dynamic = 'force-dynamic'
import { SupportTicket } from '@/models'
import { ticketRoute } from '@/lib/support/http'
import { TicketError, isPartner, isStaff, ticketScope } from '@/lib/support/access'
import { metaOf, pageOf, SORTS, statusCounts, statusFilter, teamTicketFilter } from '@/lib/support/query'
import { teamRows } from '@/lib/support/serialize'

// GET /api/support/tickets — the tickets this staff member, freelancer, agency or supplier
// may open. ?status=ACTIVE|OPEN|…|ALL &urgency= &who=me|none &search= &startDate= &endDate=
// (the day it was opened) &projectId= &clientId= &sort=urgent|recent|oldest &page= &limit=
export const GET = ticketRoute('GET /api/support/tickets', async ({ request, session }) => {
  if (!isStaff(session) && !isPartner(session)) throw new TicketError('Unauthorised', 401)
  const params = new URL(request.url).searchParams
  const filter = await teamTicketFilter(params, { scope: await ticketScope(session), userId: session.user.id })
  const page   = pageOf(params)
  const status = params.get('status') || 'ACTIVE'
  const where  = { $and: [filter, statusFilter(status)] }
  const [rows, total, counts] = await Promise.all([
    SupportTicket.find(where).sort(SORTS[params.get('sort')] ?? SORTS[status === 'RESOLVED' || status === 'ALL' ? 'recent' : 'urgent']).skip(page.skip).limit(page.limit).lean(),
    SupportTicket.countDocuments(where),
    statusCounts(filter),
  ])
  return { data: await teamRows(rows, session), meta: metaOf(page, total), counts }
})

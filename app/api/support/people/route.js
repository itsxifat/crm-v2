export const dynamic = 'force-dynamic'
import { ticketRoute } from '@/lib/support/http'
import { openTicket } from '@/lib/support/access'
import { searchPeople } from '@/lib/support/people'
import { canDo } from '@/lib/rbac'
import { KINDS } from '@/lib/support/constants'

// GET /api/support/people?ticketId=&q=&kind= — who can be put on a ticket; for its managers.
export const GET = ticketRoute('GET /api/support/people', async ({ request, session }) => {
  const params = new URL(request.url).searchParams
  await openTicket(session, params.get('ticketId'), 'manage')
  const kind = params.get('kind')
  return { data: await searchPeople({ q: String(params.get('q') ?? '').trim().slice(0, 80), kinds: KINDS.includes(kind) ? [kind] : KINDS, limit: 40, contacts: canDo(session, 'pii.contact.view') }) }
})

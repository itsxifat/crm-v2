export const dynamic = 'force-dynamic'
import { Project } from '@/models'
import { resolveActiveClient } from '@/lib/clientAccess'
import { ticketRoute } from '@/lib/support/http'
import { TicketError } from '@/lib/support/access'
import { productsOf } from '@/lib/support/products'

// GET /api/client/tickets/options — what this customer can open a ticket about.
export const GET = ticketRoute('GET /api/client/tickets/options', async ({ session }) => {
  if (session.user.role !== 'CLIENT') throw new TicketError('Unauthorised', 401)
  const { client, error } = await resolveActiveClient(session)
  if (error === 'SELECT_COMPANY') throw new TicketError('Choose which company you are here for first', 409)
  if (!client) return { data: { projects: [], products: [] } }
  const [projects, products] = await Promise.all([
    Project.find({ clientId: client._id }).select('name projectCode status').sort({ createdAt: -1 }).lean(),
    productsOf(client._id),
  ])
  return { data: {
    projects: projects.map(p => ({ id: String(p._id), name: p.name, code: p.projectCode ?? null, status: p.status })),
    products: products.map(({ id, label, description }) => ({ id, label, description })),
  } }
})

export const dynamic = 'force-dynamic'
import { Client } from '@/models'
import { canDo } from '@/lib/rbac'
import { isValidObjectId } from '@/lib/objectId'
import { readBody } from '@/lib/mobile/http'
import { ticketRoute } from '@/lib/support/http'
import { TicketError, isStaff } from '@/lib/support/access'
import { allProducts, productsOf } from '@/lib/support/products'
import { logActivity } from '@/lib/logActivity'

async function view(session, id) {
  const [all, used] = await Promise.all([allProducts(), productsOf(id)])
  const from = new Map(used.map(p => [p.id, p.from]))
  return { canEdit: canDo(session, 'sales.customers.update'), products: all.filter(p => p.active || from.has(p.id)).map(p => ({ id: p.id, label: p.label, from: from.get(p.id) ?? null })) }
}
async function load(session, id, perm) {
  if (!isStaff(session) || !canDo(session, perm)) throw new TicketError('Forbidden', 403)
  const client = isValidObjectId(id) ? await Client.findById(id).select('_id').lean() : null
  if (!client) throw new TicketError('Client not found', 404)
}

// GET /api/clients/[id]/products — our products and which of them this customer uses:
// from = ACCOUNT (linked account), INVOICE (invoiced for it), STAFF (ticked here) or null.
export const GET = ticketRoute('GET /api/clients/[id]/products', async ({ session, params }) => {
  await load(session, params.id, 'sales.customers.view')
  return { data: await view(session, params.id) }
})

// PUT /api/clients/[id]/products — { products: [id] }: the ticked ones.
export const PUT = ticketRoute('PUT /api/clients/[id]/products', async ({ request, session, params }) => {
  await load(session, params.id, 'sales.customers.update')
  const { products } = await readBody(request) ?? {}
  const known = new Set((await allProducts()).map(p => p.id))
  if (!Array.isArray(products) || products.some(p => !known.has(p))) throw new TicketError('Unknown product')
  await Client.updateOne({ _id: params.id }, { $set: { products: [...new Set(products)] } })
  logActivity({ userId: session.user.id, userRole: session.user.role, action: 'UPDATE', entity: 'CLIENT', entityId: params.id, changes: JSON.stringify({ products }), request })
  return { data: await view(session, params.id) }
})

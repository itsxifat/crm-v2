export const dynamic = 'force-dynamic'
import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import connectDB from '@/lib/mongodb'
import { User } from '@/models'
import { requirePerm, canDo } from '@/lib/rbac'
import { ciContains } from '@/lib/searchMatch'
import { codeContains } from '@/lib/codes'
import { PRODUCT_USER } from '@/lib/products/catalog'
import { Client, PRODUCT_USER_POPULATE, billsByClient, productByKey, productUserRows } from './_lib/shared'
import { rangeFromParams } from '@/lib/dateRange'

// GET /api/product-users?product=envo|ncom&search=&page=&limit=   (sales.customers.view)
// The users of one of our products (Envo accounts, NCOM workspaces) — what the CRM
// knows of each and what the product billed them. Customers of the CRM who also hold
// an account are listed too (isCustomer). Newest first.
// → { data: [row], meta: { page, limit, total, pages }, stats: { users, alsoCustomers, paid, unpaid, unpaidBills } }
export async function GET(request) {
  try {
    const session = await getServerSession(authOptions)
    const denied  = requirePerm(session, 'sales.customers.view')
    if (denied) return denied

    const sp = new URL(request.url).searchParams
    const product = productByKey(sp.get('product'))
    if (!product) return NextResponse.json({ error: 'Unknown product' }, { status: 404 })
    const page  = Math.max(1, parseInt(sp.get('page') ?? '1', 10) || 1)
    const limit = Math.min(100, Math.max(1, parseInt(sp.get('limit') ?? '25', 10) || 25))
    const search = (sp.get('search') ?? '').trim().slice(0, 100)

    await connectDB()

    const base = { [product.idField]: { $ne: null } }
    const filter = { ...base }
    const { range, error: rangeError } = rangeFromParams(sp)
    if (rangeError) return NextResponse.json({ error: rangeError }, { status: 400 })
    if (range) filter.createdAt = range
    if (search) {
      const contact = canDo(session, 'pii.contact.view')
      const users = await User.find({ $or: contact ? [{ name: ciContains(search) }, { email: ciContains(search) }, { phone: ciContains(search) }] : [{ name: ciContains(search) }] })
        .select('_id').limit(500).lean()
      const code = codeContains(search)
      const accountNo = /^\d{1,9}$/.test(search.replace(/^#/, '')) ? Number(search.replace(/^#/, '')) : null
      filter.$or = [
        { company: ciContains(search) },
        { contactPerson: ciContains(search) },
        ...(contact ? [{ companyEmail: ciContains(search) }, { companyPhone: ciContains(search) }] : []),
        ...(users.length ? [{ userId: { $in: users.map(u => u._id) } }] : []),
        ...(code ? [{ clientCode: code }] : []),
        ...(accountNo ? [{ [product.idField]: accountNo }] : []),
      ]
    }

    const [clients, total, everyone] = await Promise.all([
      Client.find(filter).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).populate(PRODUCT_USER_POPULATE).lean(),
      Client.countDocuments(filter),
      Client.find(base).select('_id kind').lean(),
    ])

    const bills = await billsByClient(product, clients.map(c => c._id))
    const all = await billsByClient(product, everyone.map(c => c._id))
    let paid = 0, unpaid = 0, unpaidBills = 0
    for (const b of all.values()) { paid += b.paid; unpaid += b.unpaid; unpaidBills += b.unpaidCount }

    return NextResponse.json({
      data: productUserRows(session, product, clients, bills),
      meta: { page, limit, total, pages: Math.max(1, Math.ceil(total / limit)) },
      stats: {
        users:         everyone.length,
        alsoCustomers: everyone.filter(c => c.kind !== PRODUCT_USER).length,
        paid:          Math.round(paid * 100) / 100,
        unpaid:        Math.round(unpaid * 100) / 100,
        unpaidBills,
      },
      product: { key: product.key, label: product.label, description: product.productDescription, noun: product.customerNoun },
    })
  } catch (err) {
    console.error('[GET /api/product-users]', err)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}

export const dynamic = 'force-dynamic'
import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import connectDB from '@/lib/mongodb'
import { Invoice, ProjectPayment } from '@/models'
import { requirePerm } from '@/lib/rbac'
import { isValidObjectId } from '@/lib/objectId'
import { logActivity } from '@/lib/logActivity'
import { BIN_REGEX, normalizeBin } from '@/lib/tax/catalog'
import { PRODUCT_USER, productOfClient } from '@/lib/products/catalog'
import { Client, PRODUCT_USER_POPULATE, billsByClient, crmBusinessOf, productUserRows } from '../_lib/shared'

const notFound = () => NextResponse.json({ error: 'Not found' }, { status: 404 })

// GET /api/product-users/[id]   (sales.customers.view)
// One product user (or a customer's product account): who it is, what its product
// billed it and the payments received on those bills, newest first.
// → { data: { ...row, invoices: [...], payments: [...] } }
export async function GET(_request, { params }) {
  try {
    const session = await getServerSession(authOptions)
    const denied  = requirePerm(session, 'sales.customers.view')
    if (denied) return denied
    if (!isValidObjectId(params.id)) return notFound()

    await connectDB()
    const client = await Client.findById(params.id).populate(PRODUCT_USER_POPULATE).lean()
    const product = productOfClient(client)
    if (!client || !product) return notFound()

    const own = { clientId: client._id, [product.idField]: { $ne: null } }
    const [invoices, payments, bills] = await Promise.all([
      Invoice.find(own).select(`invoiceNumber status issueDate dueDate paidAt total paidAmount vatAmount ${product.idField}`).sort({ issueDate: -1, createdAt: -1 }).limit(200).lean(),
      ProjectPayment.find(own).select(`amount customerPaid paymentDate paymentMethod channel status invoiceId transactionId ${product.idField}`)
        .populate({ path: 'invoiceId', select: 'invoiceNumber' })
        .populate({ path: 'transactionId', select: 'txnId' })
        .sort({ paymentDate: -1 }).limit(200).lean(),
      billsByClient(product, [client._id]),
    ])
    const [row] = productUserRows(session, product, [client], bills)

    return NextResponse.json({
      data: {
        ...row,
        productLabel: product.label,
        productNoun:  product.customerNoun,
        invoices: invoices.map(i => ({
          id: String(i._id), invoiceNumber: i.invoiceNumber, status: i.status, accountInvoiceId: i[product.idField] ?? null,
          issueDate: i.issueDate ?? null, dueDate: i.dueDate ?? null, paidAt: i.paidAt ?? null,
          total: Number(i.total) || 0, paidAmount: Number(i.paidAmount) || 0, vatAmount: Number(i.vatAmount) || 0,
        })),
        payments: payments.map(p => ({
          id: String(p._id), amount: Number(p.amount) || 0, customerPaid: p.customerPaid ?? null, paymentDate: p.paymentDate ?? null,
          method: p.paymentMethod ?? null, channel: p.channel ?? null, status: p.status,
          invoice: p.invoiceId ? { id: String(p.invoiceId._id), invoiceNumber: p.invoiceId.invoiceNumber } : null,
          txnId: p.transactionId?.txnId ?? null,
        })),
      },
    })
  } catch (err) {
    console.error('[GET /api/product-users/[id]]', err)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}

const VAT_TYPES = ['REGISTERED', 'TURNOVER', 'UNREGISTERED', 'FOREIGN']

// PATCH /api/product-users/[id]   (sales.customers.update)
//   { kind: 'CUSTOMER' | 'PRODUCT_USER' } — CUSTOMER: a product user starts buying the
//     CRM's own services and moves to Customers (keeping its product account and bills);
//     PRODUCT_USER: back to the product's users, only for a record with a product account
//     and none of the CRM's own sales on it.
//   { tax: { vatRegistrationType, bin } } — its VAT identity (FOREIGN ⇒ its product bills
//     it at zero rate; the BIN goes on its Mushak-6.3). Its other details come from the product.
export async function PATCH(request, { params }) {
  try {
    const session = await getServerSession(authOptions)
    const denied  = requirePerm(session, 'sales.customers.update')
    if (denied) return denied
    if (!isValidObjectId(params.id)) return notFound()

    const body = await request.json().catch(() => null)
    if (!body || typeof body !== 'object') return NextResponse.json({ error: 'Invalid request body' }, { status: 400 })

    await connectDB()
    const client = await Client.findById(params.id).select(`kind company clientCode envoId ncomId vatRegistrationType bin`).lean()
    const product = productOfClient(client)
    if (!client || !product) return notFound()

    if (body.tax !== undefined) {
      const t = body.tax ?? {}
      const set = {}
      if ('vatRegistrationType' in t) {
        const v = t.vatRegistrationType === '' || t.vatRegistrationType == null ? null : String(t.vatRegistrationType).toUpperCase()
        if (v !== null && !VAT_TYPES.includes(v)) return NextResponse.json({ error: `VAT status must be one of ${VAT_TYPES.join(', ')}`, field: 'vatRegistrationType' }, { status: 422 })
        set.vatRegistrationType = v
      }
      if ('bin' in t) {
        const raw = typeof t.bin === 'string' ? t.bin.replace(/\s+/g, '') : t.bin
        if (raw && !BIN_REGEX.test(raw)) return NextResponse.json({ error: 'BIN must be 9 or 13 digits, e.g. 000123456-0101', field: 'bin' }, { status: 422 })
        set.bin = raw ? (normalizeBin(raw) || raw) : null
      }
      if (!Object.keys(set).length) return NextResponse.json({ error: 'Nothing to update' }, { status: 400 })
      await Client.updateOne({ _id: client._id }, { $set: set })
      const changes = Object.fromEntries(Object.entries(set).map(([k, v]) => [k, { from: client[k] ?? null, to: v }]))
      logActivity({
        userId: session.user.id, userRole: session.user.role, action: 'UPDATE', entity: 'CLIENT', entityId: String(client._id),
        changes: { ...changes, label: client.company ?? client.clientCode ?? null, product: product.key }, request,
      })
      return NextResponse.json({ data: { id: String(client._id), ...set } })
    }

    const kind = body.kind
    if (!['CUSTOMER', PRODUCT_USER].includes(kind)) {
      return NextResponse.json({ error: 'kind must be CUSTOMER or PRODUCT_USER' }, { status: 422 })
    }
    const from = client.kind === PRODUCT_USER ? PRODUCT_USER : 'CUSTOMER'
    if (from === kind) return NextResponse.json({ data: { id: String(client._id), kind }, unchanged: true })

    if (kind === PRODUCT_USER) {
      const business = await crmBusinessOf(client._id)
      if (business.length) {
        return NextResponse.json({
          error: `${client.company ?? 'This customer'} has ${business.join(', ')} — it is a customer of the CRM's own sales, so it stays in Customers`,
        }, { status: 409 })
      }
    }

    const res = await Client.updateOne({ _id: client._id, kind: from === PRODUCT_USER ? PRODUCT_USER : { $ne: PRODUCT_USER } }, { $set: { kind } })
    if (!res.modifiedCount) return NextResponse.json({ error: 'It was changed by someone else — reload and try again' }, { status: 409 })

    logActivity({
      userId: session.user.id, userRole: session.user.role, action: 'UPDATE', entity: 'CLIENT', entityId: String(client._id),
      changes: { kind: { from, to: kind }, label: client.company ?? client.clientCode ?? null, product: product.key },
      request,
    })
    return NextResponse.json({ data: { id: String(client._id), kind } })
  } catch (err) {
    console.error('[PATCH /api/product-users/[id]]', err)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}

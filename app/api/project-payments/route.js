export const dynamic = 'force-dynamic'
import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import connectDB from '@/lib/mongodb'
import { Client, Invoice, ProjectPayment, User } from '@/models'
import { canDoAny } from '@/lib/rbac'
import { isValidObjectId } from '@/lib/objectId'
import { maskList, INVOICE_PII } from '@/lib/pii'
import { rangeFromParams } from '@/lib/dateRange'
import { ciContains } from '@/lib/searchMatch'
import { projectClauses } from '@/lib/moneySearch'

// GET /api/project-payments?status=&invoiceId=&projectId=&search=&startDate=&endDate=&page=&limit=
// Dates are the payment day; a payment without one counts on the day it was submitted.
export async function GET(request) {
  try {
    const session = await getServerSession(authOptions)
    if (!session) return NextResponse.json({ error: 'Unauthorised' }, { status: 401 })
    // Admin payment-confirmations list (financial) — confirmers / ledger viewers only
    if (!canDoAny(session, ['finance.payments.confirm', 'finance.transactions.view']))
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
    await connectDB()

    const { searchParams } = new URL(request.url)
    const page   = Math.max(1, parseInt(searchParams.get('page')  ?? '1',  10) || 1)
    const limit  = Math.min(100, Math.max(1, parseInt(searchParams.get('limit') ?? '20', 10) || 20))
    const status = searchParams.get('status')
    const skip   = (page - 1) * limit

    const filter = {}
    if (status) {
      if (!['PENDING_CONFIRMATION', 'CONFIRMED', 'REJECTED', 'REVERSED', 'REVERSING'].includes(status))
        return NextResponse.json({ error: 'Invalid status' }, { status: 400 })
      filter.status = status
    }
    for (const key of ['invoiceId', 'projectId']) {
      const v = searchParams.get(key)
      if (!v) continue
      if (!isValidObjectId(v)) return NextResponse.json({ error: `Invalid ${key}` }, { status: 400 })
      filter[key] = v
    }
    const and = []
    const { range, error: rangeError } = rangeFromParams(searchParams)
    if (rangeError) return NextResponse.json({ error: rangeError }, { status: 400 })
    if (range) and.push({ $or: [{ paymentDate: range }, { paymentDate: null, createdAt: range }] })
    const search = (searchParams.get('search') ?? '').trim().slice(0, 100)
    if (search) {
      const rx = ciContains(search)
      const users = (await User.find({ name: rx }).select('_id').limit(300).lean()).map(u => u._id)
      const [projects, invoices, clients] = await Promise.all([
        projectClauses(search),
        Invoice.find({ invoiceNumber: rx }).select('_id').limit(300).lean(),
        Client.find({ $or: [{ company: rx }, { clientCode: rx }, ...(users.length ? [{ userId: { $in: users } }] : [])] }).select('_id').limit(300).lean(),
      ])
      and.push({ $or: [
        { description: rx }, { notes: rx }, ...projects,
        ...(invoices.length ? [{ invoiceId: { $in: invoices.map(i => i._id) } }] : []),
        ...(clients.length ? [{ clientId: { $in: clients.map(c => c._id) } }] : []),
      ] })
    }
    if (and.length) filter.$and = and

    const [payments, total] = await Promise.all([
      ProjectPayment.find(filter)
        .skip(skip).limit(limit).sort({ createdAt: -1 })
        .populate({ path: 'projectId', select: 'name projectCode venture currency' })
        .populate({ path: 'invoiceId', select: 'invoiceNumber total paidAmount status currency vatTreatment vatAmount sdAmount taxableValue withheldVds withheldTds creditedAmount issuedAt unit' })
        .populate({ path: 'clientId', select: 'clientCode company userId', populate: { path: 'userId', select: 'name email avatar' } })
        .populate('submittedBy', 'name avatar')
        .populate('confirmedBy', 'name')
        .populate('reversedBy', 'name')
        .populate('accountId', 'name type currency last4 bankName mfsProvider'),
      ProjectPayment.countDocuments(filter),
    ])

    return NextResponse.json({
      data: maskList(session, payments.map(p => p.toJSON()), INVOICE_PII),
      meta: { page, limit, total, pages: Math.ceil(total / limit) },
    })
  } catch (err) {
    console.error('[GET /api/project-payments]', err)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}

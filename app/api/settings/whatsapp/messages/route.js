export const dynamic = 'force-dynamic'
import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import connectDB from '@/lib/mongodb'
import { WhatsAppMessage } from '@/models'
import { messageJson } from '@/lib/whatsapp/view'
import { rangeFromParams } from '@/lib/dateRange'
import { ciContains } from '@/lib/searchMatch'

const FILTERS = {
  all:      {},
  failed:   { direction: 'OUT', status: { $in: ['FAILED', 'SKIPPED'] } },
  replies:  { direction: 'IN' },
  auto:     { direction: 'OUT', trigger: 'AUTO' },
}

// GET /api/settings/whatsapp/messages?filter=all|failed|replies|auto&search=&startDate=&endDate=&limit=50&before=<iso>
// The latest WhatsApp messages, both ways (Configuration → WhatsApp → Message log).
export async function GET(request) {
  try {
    const session = await getServerSession(authOptions)
    if (!session || session.user.role !== 'SUPER_ADMIN') return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
    const sp = new URL(request.url).searchParams
    const filter = FILTERS[sp.get('filter')] ?? FILTERS.all
    const limit = Math.min(100, Math.max(1, Number(sp.get('limit')) || 50))
    const before = sp.get('before') ? new Date(sp.get('before')) : null
    const { range, error } = rangeFromParams(sp)
    if (error) return NextResponse.json({ error }, { status: 400 })
    const search = (sp.get('search') ?? '').trim().slice(0, 100)
    const and = [filter]
    if (before && !Number.isNaN(before.getTime())) and.push({ createdAt: { $lt: before } })
    if (range) and.push({ createdAt: range })
    if (search) {
      const rx = ciContains(search)
      // Numbers are stored in full international form, so 017… must find 88017….
      const digits = search.replace(/[\s\-()+]/g, '')
      const number = /^\d{3,}$/.test(digits) ? { $regex: digits.replace(/^(?:00)?880/, '').replace(/^0/, '') } : null
      and.push({ $or: [{ toName: rx }, { text: rx }, { 'template.name': rx }, { 'error.message': rx }, ...(number ? [{ to: number }, { from: number }] : [])] })
    }
    await connectDB()
    const rows = await WhatsAppMessage.find({ $and: and })
      .sort({ createdAt: -1 }).limit(limit + 1)
      .populate('createdBy', 'name')
      .populate('invoiceId', 'invoiceNumber')
      .populate('quotationId', 'quotationNumber')
      .lean()
    return NextResponse.json({
      data: rows.slice(0, limit).map(m => messageJson(m, { seeContact: true })),
      more: rows.length > limit,
    })
  } catch (err) {
    console.error('[GET /api/settings/whatsapp/messages]', err)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}

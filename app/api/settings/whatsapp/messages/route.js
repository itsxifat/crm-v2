export const dynamic = 'force-dynamic'
import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import connectDB from '@/lib/mongodb'
import { WhatsAppMessage } from '@/models'
import { messageJson } from '@/lib/whatsapp/view'

const FILTERS = {
  all:      {},
  failed:   { direction: 'OUT', status: { $in: ['FAILED', 'SKIPPED'] } },
  replies:  { direction: 'IN' },
  auto:     { direction: 'OUT', trigger: 'AUTO' },
}

// GET /api/settings/whatsapp/messages?filter=all|failed|replies|auto&limit=50&before=<iso>
// The latest WhatsApp messages, both ways (Configuration → WhatsApp → Message log).
export async function GET(request) {
  try {
    const session = await getServerSession(authOptions)
    if (!session || session.user.role !== 'SUPER_ADMIN') return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
    const sp = new URL(request.url).searchParams
    const filter = FILTERS[sp.get('filter')] ?? FILTERS.all
    const limit = Math.min(100, Math.max(1, Number(sp.get('limit')) || 50))
    const before = sp.get('before') ? new Date(sp.get('before')) : null
    await connectDB()
    const rows = await WhatsAppMessage.find({ ...filter, ...(before && !Number.isNaN(before.getTime()) ? { createdAt: { $lt: before } } : {}) })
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

export const dynamic = 'force-dynamic'
import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { z } from 'zod'
import { authOptions } from '@/lib/auth'
import { logActivity } from '@/lib/logActivity'
import { hit } from '@/lib/rateLimit'
import { newYearOverview, sendNewYear, sendNewYearTest, cancelNewYear, GROUP_IDS } from '@/lib/whatsapp/newYear'

const forbidden = () => NextResponse.json({ error: 'Forbidden' }, { status: 403 })

// GET /api/whatsapp/new-year — the greeting, who would get it, and what has been sent.
export async function GET() {
  try {
    const session = await getServerSession(authOptions)
    if (!session || session.user.role !== 'SUPER_ADMIN') return forbidden()
    return NextResponse.json({ data: await newYearOverview() })
  } catch (err) {
    console.error('[GET /api/whatsapp/new-year]', err)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}

const bodySchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('test'), to: z.string().trim().min(1, 'Enter a number').max(40) }).strict(),
  z.object({
    action:  z.literal('send'),
    groups:  z.array(z.enum(GROUP_IDS)).min(1, 'Choose who gets it'),
    exclude: z.array(z.string().regex(/^\d{8,15}$/)).max(5000).default([]),
    at:      z.string().datetime({ offset: true }).nullable().default(null),
  }).strict(),
  z.object({ action: z.literal('cancel') }).strict(),
])

// POST /api/whatsapp/new-year
//   { action: 'test', to }                      one message to that number
//   { action: 'send', groups, exclude?, at? }   queue it for everyone chosen (at: ISO time; none = now)
//   { action: 'cancel' }                        take back what has not gone out
export async function POST(request) {
  try {
    const session = await getServerSession(authOptions)
    if (!session || session.user.role !== 'SUPER_ADMIN') return forbidden()
    const parsed = bodySchema.safeParse(await request.json().catch(() => null))
    if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? 'Invalid request' }, { status: 422 })
    if (!hit(`new-year:${session.user.id}`, 20, 60_000).ok) return NextResponse.json({ error: 'Too many tries at once. Wait a moment.' }, { status: 429 })
    const b = parsed.data
    const userId = session.user.id
    let out
    try {
      out = b.action === 'test' ? await sendNewYearTest({ to: b.to, name: session.user.name, userId })
        : b.action === 'cancel' ? await cancelNewYear()
          : await sendNewYear({ groups: b.groups, exclude: b.exclude, at: b.at ? new Date(b.at) : null, userId })
    } catch (err) {
      if (err?.status) return NextResponse.json({ error: err.message }, { status: err.status })
      throw err
    }
    logActivity({
      userId, userRole: session.user.role, action: b.action === 'cancel' ? 'DELETE' : 'SEND', entity: 'WHATSAPP', entityId: 'new_year',
      changes: JSON.stringify({ action: b.action, ...(b.action === 'send' ? { groups: b.groups, excluded: b.exclude.length, at: b.at } : {}), ...out }), request,
    })
    return NextResponse.json({ data: out })
  } catch (err) {
    console.error('[POST /api/whatsapp/new-year]', err)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}

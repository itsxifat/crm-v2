export const dynamic = 'force-dynamic'
import { timingSafeEqual } from 'crypto'
import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { runWhatsAppPass } from '@/lib/whatsapp/worker'

function secretMatches(given, expected) {
  if (!given || !expected) return false
  const a = Buffer.from(String(given))
  const b = Buffer.from(String(expected))
  return a.length === b.length && timingSafeEqual(a, b)
}

// POST /api/cron/whatsapp — one pass of WhatsApp's background work: queued messages,
// then due / overdue reminders (only within the sending hours unless ?force=1).
// The built-in worker (instrumentation.js) does this on its own; this is for
// deployments that turn it off (WHATSAPP_WORKER=off), and for a Super Admin to run it now.
//   POST /api/cron/whatsapp   header  x-cron-secret: $CRON_SECRET
export async function POST(request) {
  try {
    const viaCron = secretMatches(request.headers.get('x-cron-secret'), process.env.CRON_SECRET)
    if (!viaCron) {
      const session = await getServerSession(authOptions)
      if (!session || session.user.role !== 'SUPER_ADMIN') return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
    }
    const force = new URL(request.url).searchParams.get('force') === '1'
    return NextResponse.json({ data: await runWhatsAppPass({ reminders: true, force }) })
  } catch (err) {
    console.error('[POST /api/cron/whatsapp]', err)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}

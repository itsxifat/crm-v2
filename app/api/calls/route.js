export const dynamic = 'force-dynamic'
import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { canDo } from '@/lib/rbac'
import { isStaff, phoneAccess } from '@/lib/telephony/access'
import { listCallLog, syncSoon } from '@/lib/telephony/calllog'

const fail = (error, status) => NextResponse.json({ error }, { status })

// GET /api/calls — the call log.
//   ?scope=all|mine            Call logs (all needs calls.view; mine = calls you handled)
//   ?clientId= | ?leadId=      a client's or lead's calls (their page)
//   ?number=                   calls with a number (the caller panel; people with a phone)
//   &direction= &status=missed|answered|unanswered &q= &from= &to= (YYYY-MM-DD) &page= &limit=
export async function GET(request) {
  try {
    const session = await getServerSession(authOptions)
    if (!isStaff(session)) return fail('Forbidden', 403)
    const sp = new URL(request.url).searchParams
    const access = await phoneAccess(session)
    // Calls end on Envo: bring the latest in before answering (waits 2.5 s at most).
    await syncSoon()

    const where = sp.get('clientId') ? { clientId: sp.get('clientId') }
      : sp.get('leadId') ? { leadId: sp.get('leadId') }
        : sp.get('number') ? { number: sp.get('number') }
          : { scope: sp.get('scope') === 'all' ? 'all' : 'mine' }
    const filters = Object.fromEntries(['direction', 'status', 'q', 'from', 'to', 'page', 'limit'].map(k => [k, sp.get(k)]))
    const out = await listCallLog(session, where, filters, { hasPhone: access.ok })
    if (out.error) return fail(out.error, out.status)
    return NextResponse.json({
      data: {
        ...out,
        canSeeAll: canDo(session, 'calls.view'),
        hasPhone: access.ok,
      },
    }, { headers: { 'Cache-Control': 'no-store' } })
  } catch (err) {
    console.error('[GET /api/calls]', err)
    return fail('Internal server error', 500)
  }
}

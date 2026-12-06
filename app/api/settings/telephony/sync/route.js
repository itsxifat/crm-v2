export const dynamic = 'force-dynamic'
import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { syncCalls, callSyncStatus } from '@/lib/telephony/calllog'

// POST /api/settings/telephony/sync — read Envo's call records now (Super Admin).
export async function POST() {
  try {
    const session = await getServerSession(authOptions)
    if (!session || session.user.role !== 'SUPER_ADMIN') return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
    let result
    try {
      result = await syncCalls({ force: true })
    } catch (err) {
      return NextResponse.json({ ok: false, message: err?.message || 'Could not read Envo’s calls', status: await callSyncStatus() })
    }
    if (result?.skipped === 'off') return NextResponse.json({ ok: false, message: 'Turn calling on and save the API key first', status: await callSyncStatus() })
    return NextResponse.json({ ok: true, result, status: await callSyncStatus() })
  } catch (err) {
    console.error('[POST /api/settings/telephony/sync]', err)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}

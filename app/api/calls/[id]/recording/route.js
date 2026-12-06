export const dynamic = 'force-dynamic'
import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import connectDB from '@/lib/mongodb'
import { CallLog } from '@/models'
import { isValidObjectId } from '@/lib/objectId'
import { logActivity } from '@/lib/logActivity'
import { isStaff, phoneAccess } from '@/lib/telephony/access'
import { canSeeCall, canPlayRecording } from '@/lib/telephony/calllog'
import { fetchRecording, readySettings, EnvoError } from '@/lib/telephony/envo'

const fail = (error, status) => NextResponse.json({ error }, { status })
const PASS_HEADERS = ['content-type', 'content-length', 'content-range', 'accept-ranges', 'last-modified', 'etag']

// GET /api/calls/[id]/recording — the call's recording, streamed from Envo (the API key
// stays here). Range requests pass through, so the player can seek. ?download=1 saves it.
export async function GET(request, { params }) {
  try {
    const session = await getServerSession(authOptions)
    if (!isStaff(session)) return fail('Forbidden', 403)
    if (!isValidObjectId(params.id)) return fail('Recording not found', 404)
    await connectDB()
    const log = await CallLog.findById(params.id).lean()
    const access = await phoneAccess(session)
    if (!(await canSeeCall(session, log, { hasPhone: access.ok }))) return fail('Recording not found', 404)
    if (!log.recordingId) return fail('This call has no recording', 404)
    if (!canPlayRecording(session, log)) return fail('Listening to recordings needs the “Listen to call recordings” permission', 403)

    const settings = await readySettings()
    const range = request.headers.get('range')
    const res = await fetchRecording(settings, log.recordingId, { range })

    // Once per listen, not per seek.
    if (!range || /^bytes=0-/.test(range)) {
      logActivity({
        userId: session.user.id, userRole: session.user.role, action: 'LISTEN', entity: 'CALL_RECORDING',
        entityId: String(log._id), changes: JSON.stringify({ envoId: log.envoId }), request,
      })
    }
    const headers = new Headers({ 'Cache-Control': 'private, no-store' })
    for (const h of PASS_HEADERS) { const v = res.headers.get(h); if (v) headers.set(h, v) }
    if (!headers.get('content-type')) headers.set('content-type', 'audio/wav')
    const day = new Date(log.startedAt).toISOString().slice(0, 10)
    headers.set('Content-Disposition', `${new URL(request.url).searchParams.get('download') ? 'attachment' : 'inline'}; filename="call-${day}-${log._id}.wav"`)
    return new Response(res.body, { status: res.status, headers })
  } catch (err) {
    if (err instanceof EnvoError) return fail(err.message, err.status === 404 ? 404 : 502)
    console.error('[GET /api/calls/[id]/recording]', err)
    return fail('Internal server error', 500)
  }
}

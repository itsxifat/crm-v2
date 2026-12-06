export const dynamic = 'force-dynamic'
import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { z } from 'zod'
import { authOptions } from '@/lib/auth'
import connectDB from '@/lib/mongodb'
import { CallLog } from '@/models'
import { isValidObjectId } from '@/lib/objectId'
import { isStaff, phoneAccess } from '@/lib/telephony/access'
import { canSeeCall, addCallNote } from '@/lib/telephony/calllog'

const fail = (error, status) => NextResponse.json({ error }, { status })
const bodySchema = z.object({ text: z.string().trim().min(1, 'Write the note first').max(2000) }).strict()

// POST /api/calls/[id]/notes — { text }: a note on a call this person can see.
export async function POST(request, { params }) {
  try {
    const session = await getServerSession(authOptions)
    if (!isStaff(session)) return fail('Forbidden', 403)
    if (!isValidObjectId(params.id)) return fail('Call not found', 404)
    let raw
    try { raw = await request.json() } catch { return fail('Invalid JSON body', 400) }
    const parsed = bodySchema.safeParse(raw ?? {})
    if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? 'Invalid note', 422)
    await connectDB()
    const log = await CallLog.findById(params.id).lean()
    const access = await phoneAccess(session)
    if (!(await canSeeCall(session, log, { hasPhone: access.ok }))) return fail('Call not found', 404)
    return NextResponse.json({ data: await addCallNote(session, log, parsed.data.text) })
  } catch (err) {
    console.error('[POST /api/calls/[id]/notes]', err)
    return fail('Internal server error', 500)
  }
}

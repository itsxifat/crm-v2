export const dynamic = 'force-dynamic'
import { z } from 'zod'
import { phoneRoute, json, fail } from '@/lib/telephony/route'
import { recordCrmCall, addCallNote } from '@/lib/telephony/calllog'

const bodySchema = z.object({
  direction:  z.enum(['incoming', 'outgoing']),
  number:     z.string().trim().min(1).max(40),
  startedAt:  z.number().int().positive(),
  answeredAt: z.number().int().positive().nullable().optional(),
  endedAt:    z.number().int().positive().nullable().optional(),
  status:     z.enum(['answered', 'missed', 'declined', 'failed', 'cancelled']).optional(),
  text:       z.string().trim().min(1, 'Write the note first').max(2000),
}).strict()

// POST /api/telephony/calls/note — a note on the call just made or taken in the CRM,
// found by its number and start (the phone's report may still be on its way).
export async function POST(request) {
  return phoneRoute('POST /api/telephony/calls/note', async ({ session, access }) => {
    let raw
    try { raw = await request.json() } catch { return fail('Invalid JSON body', 400) }
    const parsed = bodySchema.safeParse(raw ?? {})
    if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? 'Invalid note', 422)
    const { text, ...report } = parsed.data
    const log = await recordCrmCall(session.user, access.extension, report)
    if (!log) return fail('That call could not be found', 404)
    return json({ data: await addCallNote(session, log, text) })
  })
}

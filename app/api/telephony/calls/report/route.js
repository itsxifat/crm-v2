export const dynamic = 'force-dynamic'
import { z } from 'zod'
import { phoneRoute, json, fail } from '@/lib/telephony/route'
import { recordCrmCall } from '@/lib/telephony/calllog'

const reportSchema = z.object({
  direction:  z.enum(['incoming', 'outgoing']),
  number:     z.string().trim().min(1).max(40),
  startedAt:  z.number().int().positive(),
  answeredAt: z.number().int().positive().nullable().optional(),
  endedAt:    z.number().int().positive().nullable().optional(),
  status:     z.enum(['answered', 'missed', 'declined', 'failed', 'cancelled']).optional(),
}).strict()

// POST /api/telephony/calls/report — the phone, when a call made or taken in the CRM
// ends: puts it in the call log under this person (lib/telephony/calllog.js).
export async function POST(request) {
  return phoneRoute('POST /api/telephony/calls/report', async ({ session, access }) => {
    let raw
    try { raw = await request.json() } catch { return fail('Invalid JSON body', 400) }
    const parsed = reportSchema.safeParse(raw ?? {})
    if (!parsed.success) return fail('Invalid report', 422)
    const r = parsed.data
    if (Math.abs(Date.now() - r.startedAt) > 24 * 3600_000) return fail('That call is too old to report', 422)
    const log = await recordCrmCall(session.user, access.extension, r)
    return json({ data: { id: log ? String(log._id) : null } })
  })
}

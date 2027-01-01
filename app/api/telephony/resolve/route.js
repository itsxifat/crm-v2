export const dynamic = 'force-dynamic'
import { z } from 'zod'
import { resolveTarget } from '@/lib/telephony/lookup'
import { phoneRoute, json, fail } from '@/lib/telephony/route'
import { logActivity } from '@/lib/logActivity'
import { callBackNumber } from '@/lib/telephony/calllog'

const bodySchema = z.object({
  type:  z.enum(['client', 'lead', 'call', 'ticket']),
  id:    z.string().trim().min(1).max(64),
  field: z.string().trim().min(1).max(32).optional(),   // client, lead and ticket: which of its numbers
}).strict()

// POST /api/telephony/resolve — { type, id, field } → the number a call button dials.
// Call buttons name the record, not the number, so they work where the number is
// shown masked; every call placed this way is in the activity log.
export async function POST(request) {
  return phoneRoute('POST /api/telephony/resolve', async ({ session, access }) => {
    let raw
    try { raw = await request.json() } catch { return fail('Invalid JSON body', 400) }
    const parsed = bodySchema.safeParse(raw ?? {})
    if (!parsed.success) return fail('Invalid request', 422)
    const target = parsed.data
    const found = target.type === 'call'
      ? await callBackNumber(session, target.id, access.extension)
      : await resolveTarget(session, target)
    if (!found) return fail('There is no number to call there', 404)
    logActivity({
      userId: session.user.id, userRole: session.user.role, action: 'CALL',
      entity: { client: 'CLIENT', lead: 'LEAD', call: 'CALL_LOG', ticket: 'SUPPORT_TICKET' }[target.type], entityId: target.id,
      changes: JSON.stringify({ field: target.field, extension: access.extension }), request,
    })
    return json({ data: found })
  })
}

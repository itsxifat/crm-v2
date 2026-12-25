export const dynamic = 'force-dynamic'
import { isValidObjectId } from '@/lib/objectId'
import { route, json, fail } from '@/lib/mobile/http'
import { revokeDevice } from '@/lib/mobile/tokens'

// DELETE /api/mobile/devices/[id] — sign one of your phones out, at once. A Super Admin can sign
// out anyone's (a lost phone).
export const DELETE = route('DELETE /api/mobile/devices/[id]', async ({ session, params }) => {
  if (!isValidObjectId(params.id)) return fail('Not found', 404)
  const r = await revokeDevice({ _id: params.id, ...(session.user.role !== 'SUPER_ADMIN' && { userId: session.user.id }) })
  return r.modifiedCount ? json({ success: true }) : fail('Not found', 404)
})

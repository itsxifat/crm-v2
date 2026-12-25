export const dynamic = 'force-dynamic'
import { User, MobileDevice } from '@/models'
import { route, json, fail, currentDeviceId } from '@/lib/mobile/http'
import { bootstrapFor } from '@/lib/mobile/bootstrap'

// GET /api/mobile/bootstrap — who is signed in, what they may do, which modules they have.
export const GET = route('GET /api/mobile/bootstrap', async ({ session }) => {
  const id = await currentDeviceId()
  const [user, device] = await Promise.all([User.findById(session.user.id).lean(), id && MobileDevice.findById(id).lean()])
  if (!user || !device) return fail('Only for the mobile app', 403)
  return json({ data: await bootstrapFor(user, device) })
})

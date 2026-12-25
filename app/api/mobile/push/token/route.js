export const dynamic = 'force-dynamic'
import { MobileDevice } from '@/models'
import { route, json, fail, readBody, currentDeviceId } from '@/lib/mobile/http'

// PUT /api/mobile/push/token — { token | null }: where this phone's pushes go.
export const PUT = route('PUT /api/mobile/push/token', async ({ request }) => {
  const token = (await readBody(request))?.token ?? null
  if (token !== null && (typeof token !== 'string' || token.length < 20 || token.length > 4096)) return fail('Invalid token', 422)
  const id = await currentDeviceId()
  if (!id) return fail('Only for the mobile app', 403)
  // The same phone may have had someone else signed in: the token follows the current person.
  if (token) await MobileDevice.updateMany({ pushToken: token, _id: { $ne: id } }, { $set: { pushToken: null } })
  await MobileDevice.updateOne({ _id: id, revokedAt: null }, { $set: { pushToken: token, pushTokenAt: token ? new Date() : null } })
  return json({ success: true })
})

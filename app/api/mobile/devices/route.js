export const dynamic = 'force-dynamic'
import { MobileDevice } from '@/models'
import { route, json, currentDeviceId } from '@/lib/mobile/http'

// GET /api/mobile/devices — the phones this person is signed in on.
export const GET = route('GET /api/mobile/devices', async ({ session }) => {
  const here = await currentDeviceId()
  const list = await MobileDevice.find({ userId: session.user.id, revokedAt: null, expiresAt: { $gt: new Date() } })
    .sort({ lastSeenAt: -1 }).lean()
  return json({ data: list.map(d => ({
    id: String(d._id), name: d.name, platform: d.platform, osVersion: d.osVersion, appVersion: d.appVersion,
    signedInAt: d.signedInAt, lastSeenAt: d.lastSeenAt, push: !!d.pushToken, current: String(d._id) === here,
  })) })
})

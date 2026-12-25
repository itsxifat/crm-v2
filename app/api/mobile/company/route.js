export const dynamic = 'force-dynamic'
import { User, MobileDevice, CompanyMembership } from '@/models'
import { isValidObjectId } from '@/lib/objectId'
import { route, json, fail, readBody, currentDeviceId } from '@/lib/mobile/http'
import { mintSessionJwt, ACCESS_TTL_S } from '@/lib/mobile/tokens'

// POST /api/mobile/company — { clientId }: the company a client login works in on this phone.
// Returns a new access token that carries the choice.
export const POST = route('POST /api/mobile/company', async ({ request, session }) => {
  const clientId = (await readBody(request))?.clientId
  if (session.user.role !== 'CLIENT' || !isValidObjectId(clientId)) return fail('Choose a company', 422)
  if (!(await CompanyMembership.exists({ userId: session.user.id, clientId, status: 'ACTIVE' }))) {
    return fail('You are not a member of that company', 403)
  }
  const device = await MobileDevice.findByIdAndUpdate(await currentDeviceId(), { $set: { activeClientId: clientId } }, { new: true })
  if (!device) return fail('Only for the mobile app', 403)
  const user = await User.findById(session.user.id).lean()
  return json({ data: { accessToken: await mintSessionJwt(user, device), accessExpiresAt: Date.now() + ACCESS_TTL_S * 1000 } })
})

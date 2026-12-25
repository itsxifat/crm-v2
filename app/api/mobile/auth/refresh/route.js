export const dynamic = 'force-dynamic'
import { route, json, fail, readBody, requestIp } from '@/lib/mobile/http'
import { refreshDevice } from '@/lib/mobile/tokens'

// POST /api/mobile/auth/refresh — { refreshToken, device? } → a new token pair.
// 401 = signed out for good; 409 = another refresh got there first, try again.
export const POST = route('POST /api/mobile/auth/refresh', async ({ request }) => {
  const body = await readBody(request)
  const result = await refreshDevice(body?.refreshToken, body?.device, requestIp(request))
  if (!result) return fail('Signed out', 401)
  if (result.conflict) return fail('Try again', 409)
  const { accessToken, accessExpiresAt, refreshToken } = result
  return json({ data: { accessToken, accessExpiresAt, refreshToken } })
}, { auth: false })

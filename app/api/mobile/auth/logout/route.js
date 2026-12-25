export const dynamic = 'force-dynamic'
import { route, json, readBody } from '@/lib/mobile/http'
import { signOutWithToken } from '@/lib/mobile/tokens'

// POST /api/mobile/auth/logout — { refreshToken }. Works with an expired access token too.
export const POST = route('POST /api/mobile/auth/logout', async ({ request }) => {
  await signOutWithToken((await readBody(request))?.refreshToken)
  return json({ success: true })
}, { auth: false })

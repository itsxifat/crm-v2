export const dynamic = 'force-dynamic'
import { authOptions } from '@/lib/auth'
import { User } from '@/models'
import { route, json, fail, readBody, requestIp } from '@/lib/mobile/http'
import { signInDevice } from '@/lib/mobile/tokens'
import { bootstrapFor } from '@/lib/mobile/bootstrap'

// POST /api/mobile/auth/login — { identifier, password | otp, device: { installId, name, … } }
// The same check as the web sign-in (email / phone / Client ID, lockout, audit entry).
export const POST = route('POST /api/mobile/auth/login', async ({ request }) => {
  const body = await readBody(request)
  const { identifier, password, otp } = body ?? {}
  if (typeof identifier !== 'string' || !identifier.trim() || !(password || otp)) {
    return fail('Enter your email, phone or Client ID and your password', 422)
  }
  const provider = authOptions.providers.find(p => p.id === 'credentials')
  let signedIn
  try {
    signedIn = await provider.options.authorize(
      { identifier, ...(otp ? { otp: String(otp) } : { password: String(password) }) },
      { headers: Object.fromEntries(request.headers) },
    )
  } catch (err) {
    if (/too many/i.test(err?.message ?? '')) return fail(err.message, 429)
    throw err
  }
  if (!signedIn) return fail(otp ? 'That code is wrong or has expired' : 'Wrong sign-in details', 401)

  const user = await User.findById(signedIn.id).lean()
  const { device, ...tokens } = await signInDevice(user, body.device, requestIp(request))
  return json({ data: { ...tokens, deviceId: String(device._id), bootstrap: await bootstrapFor(user, device) } })
}, { auth: false })

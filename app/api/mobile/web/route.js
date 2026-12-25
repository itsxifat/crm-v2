export const dynamic = 'force-dynamic'
import { NextResponse } from 'next/server'
import { User, MobileDevice } from '@/models'
import { authOptions } from '@/lib/auth'
import { route, fail, currentDeviceId } from '@/lib/mobile/http'
import { mintSessionJwt } from '@/lib/mobile/tokens'
import { APP_VIEW_COOKIE } from '@/lib/mobile/appView'

// Documents the app shows as pages (invoice, payslip, voucher…) are API routes that return HTML.
const PRINTABLE = /^\/api\/[^?]*\/(pdf|print|slip|voucher|letter)(\?|$)/

const WEB_TTL_S = 8 * 60 * 60   // same as a browser session (lib/auth.js)

// GET /api/mobile/web?to=/admin/tax — opens a CRM page inside the app, already signed in.
// The app calls it with its bearer token; the reply sets the web session cookie and goes on
// to the page. The cookie names the phone, so signing the phone out ends it too.
export const GET = route('GET /api/mobile/web', async ({ request, session }) => {
  const to = new URL(request.url).searchParams.get('to') ?? '/'
  // Our own pages only: one leading slash, no scheme, host or backslash tricks.
  if (!/^\/(?![/\\])[^\\\s]*$/.test(to) || (to.startsWith('/api/') && !PRINTABLE.test(to))) return fail('Unknown page', 422)
  const [user, device] = await Promise.all([
    User.findById(session.user.id).lean(), MobileDevice.findById(await currentDeviceId()).lean(),
  ])
  if (!user || !device) return fail('Only for the mobile app', 403)

  // A relative Location: behind the proxy the server does not know its public address.
  const res = new NextResponse(null, { status: 303, headers: { Location: to } })
  const { name, options } = authOptions.cookies.sessionToken
  res.cookies.set(name, await mintSessionJwt(user, device, WEB_TTL_S), { ...options, maxAge: WEB_TTL_S })
  res.cookies.set(APP_VIEW_COOKIE, '1', { path: '/', sameSite: 'lax', secure: options.secure, maxAge: WEB_TTL_S })
  return res
})

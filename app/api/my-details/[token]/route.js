export const dynamic = 'force-dynamic'
import { NextResponse } from 'next/server'
import { clientIpFromHeaders } from '@/lib/clientIp'
import { hit } from '@/lib/rateLimit'
import { logActivity } from '@/lib/logActivity'
import { openDetailsLink, publicDetailsView, markOpened, saveDetails } from '@/lib/details/service'

const tooMany = (rl) => NextResponse.json({ error: 'Too many tries. Please wait a moment.' }, { status: 429, headers: { 'Retry-After': String(rl.retryAfter) } })

function failed(err, where) {
  if (err?.status) return NextResponse.json({ error: err.message, state: err.state, errors: err.errors }, { status: err.status })
  console.error(where, err)
  return NextResponse.json({ error: 'Something went wrong. Please try again.' }, { status: 500 })
}

// GET /api/my-details/:token — public: what is missing and what is on file (numbers masked)
// for the employee, freelancer or agency the link was made for.
export async function GET(request, { params }) {
  try {
    const ip = clientIpFromHeaders(h => request.headers.get(h)) ?? 'unknown'
    const rl = hit(`details:view:${ip}`, 60, 60_000)
    if (!rl.ok) return tooMany(rl)
    const open = await openDetailsLink(params.token)
    markOpened(open.link).catch(() => {})
    return NextResponse.json({ data: await publicDetailsView(open) })
  } catch (err) {
    return failed(err, '[GET /api/my-details/:token]')
  }
}

// PATCH /api/my-details/:token  { details: { [field]: value } } — public: saves what they
// filled in onto their account. An empty `details` confirms that everything is right.
export async function PATCH(request, { params }) {
  try {
    const { link, person } = await openDetailsLink(params.token)
    const rl = hit(`details:save:${link._id}`, 30, 60 * 60_000)
    if (!rl.ok) return tooMany(rl)
    const body = await request.json().catch(() => null)
    const input = body?.details
    if (!input || typeof input !== 'object' || Array.isArray(input)) return NextResponse.json({ error: 'Invalid request' }, { status: 400 })
    const out = await saveDetails({ link, person, input })
    // Which fields changed, never their values.
    logActivity({
      userId: person.userId, userRole: person.role, action: 'UPDATE', entity: person.kind === 'EMPLOYEE' ? 'EMPLOYEE' : 'FREELANCER', entityId: person.id,
      changes: JSON.stringify({ name: person.name, via: 'details link', fields: out.changed }), request,
    })
    return NextResponse.json({ data: { done: out.done, view: out.done ? null : await publicDetailsView(await openDetailsLink(params.token)) } })
  } catch (err) {
    return failed(err, '[PATCH /api/my-details/:token]')
  }
}

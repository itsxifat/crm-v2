export const dynamic = 'force-dynamic'
import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { z } from 'zod'
import { authOptions } from '@/lib/auth'
import { requireStaff, canDo } from '@/lib/rbac'
import { logActivity } from '@/lib/logActivity'
import { hit } from '@/lib/rateLimit'
import { dispatchQueued } from '@/lib/whatsapp/outbox'
import { detailsWhatsAppProblem } from '@/lib/whatsapp/accounts'
import { managedKinds, canManageKind, canCopyLink, loadPeople, loadPerson, progressOf, personJson, sendDetailsLink } from '@/lib/details/service'
import { rangeFromParams } from '@/lib/dateRange'

const forbidden = () => NextResponse.json({ error: 'You do not have permission for this' }, { status: 403 })

// The link is out and nothing is finished yet.
const WAITING = ['SENDING', 'SENT', 'DELIVERED', 'READ', 'COPIED', 'OPENED', 'PARTLY']
const VIEWS = {
  missing:  (p) => p.missing.length > 0,
  payout:   (p) => p.missing.includes('payout'),
  waiting:  (p, s) => WAITING.includes(s.state),
  complete: (p) => p.missing.length === 0,
  all:      () => true,
}

// GET /api/details-requests?view=missing|payout|waiting|complete|all&kind=&search=&page=
// Active employees, freelancers and agencies (those the caller manages), what each one
// has missing and how far their latest link got.
export async function GET(request) {
  try {
    const session = await getServerSession(authOptions)
    const denied = requireStaff(session)
    if (denied) return denied
    const kinds = managedKinds(session)
    if (!kinds.length) return forbidden()

    const sp = new URL(request.url).searchParams
    const view = VIEWS[sp.get('view')] ? sp.get('view') : 'missing'
    const kind = kinds.includes(sp.get('kind')) ? sp.get('kind') : null
    const search = (sp.get('search') ?? '').trim().toLowerCase()
    const limit = 50

    let people = await loadPeople(kinds)
    if (kind) people = people.filter(p => p.kind === kind)
    if (search) people = people.filter(p => [p.name, p.greeting, p.subtitle].some(v => v?.toLowerCase().includes(search)))
    const progress = await progressOf(people.map(p => p.userId))
    const stateOf = (p) => progress.get(p.userId) ?? { state: 'NONE', at: null }
    const { range, error: rangeError } = rangeFromParams(sp)
    if (rangeError) return NextResponse.json({ error: rangeError }, { status: 400 })
    if (range) people = people.filter(p => { const at = stateOf(p).at; return at && (!range.$gte || at >= range.$gte) && (!range.$lt || at < range.$lt) })
    const counts = Object.fromEntries(Object.entries(VIEWS).map(([k, test]) => [k, people.filter(p => test(p, stateOf(p))).length]))

    // Payout gaps first, then the most missing, then by name.
    const rows = people.filter(p => VIEWS[view](p, stateOf(p))).sort((a, b) =>
      (b.missing.includes('payout') - a.missing.includes('payout')) || (b.missing.length - a.missing.length) || a.name.localeCompare(b.name))
    const pages = Math.max(1, Math.ceil(rows.length / limit))
    const page = Math.min(pages, Math.max(1, parseInt(sp.get('page') ?? '1', 10) || 1))
    const seeContact = canDo(session, 'pii.contact.view')
    const [requestProblem, updateProblem] = await Promise.all([detailsWhatsAppProblem('DETAILS_REQUEST'), detailsWhatsAppProblem('DETAILS_UPDATE')])
    return NextResponse.json({
      data: rows.slice((page - 1) * limit, page * limit).map(p => personJson(p, stateOf(p), { seeContact })),
      meta: { page, pages, total: rows.length, limit, counts, kinds, canCopy: canCopyLink(session), problems: { missing: requestProblem, update: updateProblem } },
    })
  } catch (err) {
    console.error('[GET /api/details-requests]', err)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}

const MAX_PEOPLE = 100
const SEND_NOW_UP_TO = 5   // more than this: queued, and sent in the background

const bodySchema = z.object({
  people: z.array(z.object({ kind: z.enum(['EMPLOYEE', 'FREELANCER', 'AGENCY']), id: z.string() }).strict()).min(1).max(MAX_PEOPLE),
}).strict()

// POST /api/details-requests  { people: [{ kind, id }] }
// Sends each person a new link on WhatsApp ("missing details", or "check your details" when
// nothing is missing). 200 with one result per person: { kind, id, name, ok, error? }.
export async function POST(request) {
  try {
    const session = await getServerSession(authOptions)
    const denied = requireStaff(session)
    if (denied) return denied
    if (!managedKinds(session).length) return forbidden()
    const parsed = bodySchema.safeParse(await request.json().catch(() => null))
    if (!parsed.success) return NextResponse.json({ error: `Choose between 1 and ${MAX_PEOPLE} people` }, { status: 422 })
    const rl = hit(`details:send:${session.user.id}`, 30, 60_000)
    if (!rl.ok) return NextResponse.json({ error: 'Too many messages at once. Wait a moment.' }, { status: 429 })

    const chosen = [...new Map(parsed.data.people.map(p => [`${p.kind}:${p.id}`, p])).values()]
    const sendNow = chosen.length <= SEND_NOW_UP_TO
    const results = []
    for (const c of chosen) {
      const person = await loadPerson(c.kind, c.id)
      if (!person || !canManageKind(session, person.kind)) {
        results.push({ ...c, name: null, ok: false, error: 'Not found' })
        continue
      }
      try {
        await sendDetailsLink({ person, staffId: session.user.id, sendNow })
        results.push({ ...c, name: person.name, ok: true })
        logActivity({
          userId: session.user.id, userRole: session.user.role, action: 'SEND', entity: 'DETAILS_REQUEST', entityId: person.id,
          changes: JSON.stringify({ name: person.name, kind: person.kind, missing: person.missing }), request,
        })
      } catch (err) {
        if (!err?.status) throw err
        results.push({ ...c, name: person.name, ok: false, error: err.message })
      }
    }
    const sent = results.filter(r => r.ok).length
    if (!sendNow && sent) dispatchQueued({ limit: sent }).catch(err => console.error('[details] sending the queue failed', err?.message))
    return NextResponse.json({ data: { sent, results } })
  } catch (err) {
    console.error('[POST /api/details-requests]', err)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}

export const dynamic = 'force-dynamic'
import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { requireStaff, canDo } from '@/lib/rbac'
import { loadPerson, progressOf, personJson, payoutForStaff, canViewKind, canManageKind, canCopyLink } from '@/lib/details/service'

// GET /api/details-requests/person?kind=EMPLOYEE|FREELANCER|AGENCY&id=
// One person for the card on their profile: payout details (masked by permission), what is
// missing, and how far their latest link got.
export async function GET(request) {
  try {
    const session = await getServerSession(authOptions)
    const denied = requireStaff(session)
    if (denied) return denied
    const sp = new URL(request.url).searchParams
    const person = await loadPerson(sp.get('kind'), sp.get('id'))
    if (!person || !canViewKind(session, person.kind)) return NextResponse.json({ error: 'Not found' }, { status: 404 })
    const progress = await progressOf([person.userId])
    const manage = canManageKind(session, person.kind)
    return NextResponse.json({
      data: {
        ...personJson(person, progress.get(person.userId), { seeContact: canDo(session, 'pii.contact.view') }),
        payout:  payoutForStaff(session, person),
        canSend: manage && person.active,
        canCopy: manage && person.active && canCopyLink(session),
      },
    })
  } catch (err) {
    console.error('[GET /api/details-requests/person]', err)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}

export const dynamic = 'force-dynamic'
import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { requireStaff } from '@/lib/rbac'
import { logActivity } from '@/lib/logActivity'
import { loadPerson, canManageKind, canCopyLink, copyDetailsLink } from '@/lib/details/service'

// POST /api/details-requests/link  { kind, id } → { url, expiresAt }
// The person's link, for staff to share another way (no WhatsApp number, or it is off).
export async function POST(request) {
  try {
    const session = await getServerSession(authOptions)
    const denied = requireStaff(session)
    if (denied) return denied
    const { kind, id } = (await request.json().catch(() => null)) ?? {}
    const person = await loadPerson(kind, id)
    if (!person || !canManageKind(session, person.kind)) return NextResponse.json({ error: 'Not found' }, { status: 404 })
    if (!canCopyLink(session)) {
      return NextResponse.json({ error: 'Only staff who can see bank and ID details can copy this link' }, { status: 403 })
    }
    let link
    try { link = await copyDetailsLink({ person, staffId: session.user.id }) } catch (err) {
      if (err?.status) return NextResponse.json({ error: err.message }, { status: err.status })
      throw err
    }
    logActivity({
      userId: session.user.id, userRole: session.user.role, action: 'COPY_LINK', entity: 'DETAILS_REQUEST', entityId: person.id,
      changes: JSON.stringify({ name: person.name, kind: person.kind }), request,
    })
    return NextResponse.json({ data: link })
  } catch (err) {
    console.error('[POST /api/details-requests/link]', err)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}

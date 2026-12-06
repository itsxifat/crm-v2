export const dynamic = 'force-dynamic'
import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { z } from 'zod'
import { authOptions } from '@/lib/auth'
import { logActivity } from '@/lib/logActivity'
import { getWhatsAppSettings, whatsAppConnected } from '@/lib/whatsapp/settings'
import { templateStatuses, submitTemplates } from '@/lib/whatsapp/outbox'
import { TEMPLATE_KEYS } from '@/lib/whatsapp/templates'

const forbidden = () => NextResponse.json({ error: 'Forbidden' }, { status: 403 })

// GET /api/settings/whatsapp/templates[?fresh=1] — the CRM's templates as the WhatsApp
// Business account has them (status, rejection reason, text that differs).
export async function GET(request) {
  try {
    const session = await getServerSession(authOptions)
    if (!session || session.user.role !== 'SUPER_ADMIN') return forbidden()
    const settings = await getWhatsAppSettings()
    const fresh = new URL(request.url).searchParams.get('fresh') === '1'
    return NextResponse.json({ data: await templateStatuses(settings, { fresh }) })
  } catch (err) {
    console.error('[GET /api/settings/whatsapp/templates]', err)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}

const bodySchema = z.object({
  action: z.enum(['submit', 'update']),
  keys:   z.array(z.enum(TEMPLATE_KEYS)).optional(),
}).strict()

// POST /api/settings/whatsapp/templates
//   { action: 'submit' }   creates the templates missing on the account
//   { action: 'update', keys? }  edits those whose text differs (they go back to review)
export async function POST(request) {
  try {
    const session = await getServerSession(authOptions)
    if (!session || session.user.role !== 'SUPER_ADMIN') return forbidden()
    let raw
    try { raw = await request.json() } catch { return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 }) }
    const parsed = bodySchema.safeParse(raw ?? {})
    if (!parsed.success) return NextResponse.json({ error: 'Invalid request' }, { status: 422 })
    const settings = await getWhatsAppSettings()
    if (!whatsAppConnected(settings) || !settings.wabaId) {
      return NextResponse.json({ error: 'Save the phone number ID, the WhatsApp Business account ID and the access token first.' }, { status: 409 })
    }
    let out
    try {
      out = await submitTemplates(settings, { keys: parsed.data.keys ?? TEMPLATE_KEYS, update: parsed.data.action === 'update' })
    } catch (err) {
      if (err?.status) return NextResponse.json({ error: err.message }, { status: err.status })
      throw err
    }
    logActivity({
      userId: session.user.id, userRole: session.user.role, action: 'UPDATE', entity: 'SETTINGS', entityId: 'whatsapp_templates',
      changes: JSON.stringify(out.results.map(r => ({ name: r.name, action: r.action, ok: r.ok }))), request,
    })
    return NextResponse.json({ data: { ...out, statuses: await templateStatuses(settings, { fresh: true }) } })
  } catch (err) {
    console.error('[POST /api/settings/whatsapp/templates]', err)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}

export const dynamic = 'force-dynamic'
import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { z } from 'zod'
import { authOptions } from '@/lib/auth'
import connectDB from '@/lib/mongodb'
import { WhatsAppMessage } from '@/models'
import { getWhatsAppSettings, SECRET_MASK } from '@/lib/whatsapp/settings'
import { getPhoneNumber, listTemplates, sendTemplate, friendlyGraphError } from '@/lib/whatsapp/graph'
import { toWhatsAppNumber } from '@/lib/whatsapp/phone'

const bodySchema = z.object({
  action:        z.enum(['connection', 'message']),
  to:            z.string().trim().max(40).optional(),
  // Unsaved values from the form, to try before saving.
  phoneNumberId: z.string().trim().regex(/^\d{0,30}$/).optional(),
  wabaId:        z.string().trim().regex(/^\d{0,30}$/).optional(),
  accessToken:   z.string().trim().max(1000).optional(),
  apiVersion:    z.string().trim().regex(/^v\d{2}\.\d$/).optional(),
}).strict()

const QUALITY = { GREEN: 'High', YELLOW: 'Medium', RED: 'Low', UNKNOWN: 'Not rated yet' }

// POST /api/settings/whatsapp/meta/test
//   { action: 'connection' }        reads the phone number (and counts the templates)
//   { action: 'message', to }       sends Meta's "hello_world" template to `to`
export async function POST(request) {
  try {
    const session = await getServerSession(authOptions)
    if (!session || session.user.role !== 'SUPER_ADMIN') return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
    let raw
    try { raw = await request.json() } catch { return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 }) }
    const parsed = bodySchema.safeParse(raw ?? {})
    if (!parsed.success) return NextResponse.json({ error: 'Invalid request' }, { status: 422 })
    const b = parsed.data

    const saved = await getWhatsAppSettings()
    const s = {
      ...saved,
      phoneNumberId: b.phoneNumberId || saved.phoneNumberId,
      wabaId:        b.wabaId || saved.wabaId,
      accessToken:   b.accessToken && b.accessToken !== SECRET_MASK ? b.accessToken : saved.accessToken,
      apiVersion:    b.apiVersion || saved.apiVersion,
    }
    if (!s.phoneNumberId || !s.accessToken) return NextResponse.json({ ok: false, message: 'Enter the phone number ID and the access token first.' })

    if (b.action === 'connection') {
      let phone
      try {
        phone = await getPhoneNumber(s)
      } catch (err) {
        return NextResponse.json({ ok: false, message: friendlyGraphError(err) })
      }
      let templates = null
      let templatesError = null
      if (s.wabaId) {
        try { templates = (await listTemplates(s)).length } catch (err) { templatesError = friendlyGraphError(err) }
      }
      return NextResponse.json({
        ok: true,
        message: `Connected: ${phone.verified_name || 'WhatsApp Business'} (${phone.display_phone_number || s.phoneNumberId})`,
        phone: {
          number:       phone.display_phone_number ?? null,
          name:         phone.verified_name ?? null,
          nameStatus:   phone.name_status ?? null,
          quality:      QUALITY[phone.quality_rating] ?? phone.quality_rating ?? null,
          verification: phone.code_verification_status ?? null,
          platform:     phone.platform_type ?? null,
        },
        templates,
        templatesError: s.wabaId ? templatesError : 'Enter the WhatsApp Business account ID to manage templates.',
      })
    }

    const to = toWhatsAppNumber(b.to)
    if (!to) return NextResponse.json({ ok: false, message: 'Enter the number to send the test to, e.g. 01712345678.' })
    await connectDB()
    try {
      const { wamid } = await sendTemplate(s, { to, name: 'hello_world', language: 'en_US' })
      await WhatsAppMessage.create({
        direction: 'OUT', kind: 'TEST', trigger: 'MANUAL', to,
        template: { name: 'hello_world', language: 'en_US' },
        text: 'Hello World — Welcome and congratulations!! This message demonstrates your ability to send a WhatsApp message notification from the Cloud API, hosted by Meta.',
        status: 'SENT', wamid, sentAt: new Date(), attempts: 1, createdBy: session.user.id,
      })
      return NextResponse.json({ ok: true, message: `Test message sent to +${to}. It shows as delivered in the message log once WhatsApp confirms it.` })
    } catch (err) {
      const hint = Number(err?.code) === 132001
        ? ' Meta’s sample “hello_world” template is not on this account. Submit the CRM’s templates and send a real message from an invoice instead.'
        : ''
      return NextResponse.json({ ok: false, message: `${friendlyGraphError(err)}${hint}` })
    }
  } catch (err) {
    console.error('[POST /api/settings/whatsapp/meta/test]', err)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}

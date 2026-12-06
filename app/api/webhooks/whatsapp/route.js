export const dynamic = 'force-dynamic'
import { timingSafeEqual } from 'crypto'
import { NextResponse } from 'next/server'
import connectDB from '@/lib/mongodb'
import { getWhatsAppSettings } from '@/lib/whatsapp/settings'
import { validSignature } from '@/lib/whatsapp/graph'
import { applyStatus, recordInbound, invalidateTemplateStatuses } from '@/lib/whatsapp/outbox'

function same(a, b) {
  const x = Buffer.from(String(a ?? ''))
  const y = Buffer.from(String(b ?? ''))
  return x.length > 0 && x.length === y.length && timingSafeEqual(x, y)
}

// GET /api/webhooks/whatsapp — Meta's check when the callback URL is saved in the app:
// hub.mode=subscribe, hub.verify_token (Configuration → WhatsApp), hub.challenge echoed back.
export async function GET(request) {
  const sp = new URL(request.url).searchParams
  const settings = await getWhatsAppSettings()
  if (sp.get('hub.mode') === 'subscribe' && same(sp.get('hub.verify_token'), settings.verifyToken)) {
    return new Response(sp.get('hub.challenge') ?? '', { status: 200, headers: { 'Content-Type': 'text/plain' } })
  }
  return new Response('Forbidden', { status: 403 })
}

// POST /api/webhooks/whatsapp — Meta's events for the WhatsApp Business account, signed
// with the app secret (X-Hub-Signature-256): message statuses (sent, delivered, read,
// failed), clients' messages, and template reviews. Always answers 200 once the
// signature checks out, so Meta does not keep retrying.
export async function POST(request) {
  const raw = Buffer.from(await request.arrayBuffer())
  const settings = await getWhatsAppSettings()
  if (!settings.appSecret) {
    console.warn('[webhooks/whatsapp] event refused: no app secret saved (Configuration → WhatsApp)')
    return NextResponse.json({ error: 'Not configured' }, { status: 503 })
  }
  if (!validSignature(raw, request.headers.get('x-hub-signature-256'), settings.appSecret)) {
    return NextResponse.json({ error: 'Invalid signature' }, { status: 401 })
  }
  let body
  try { body = JSON.parse(raw.toString('utf8')) } catch { return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 }) }
  if (body?.object !== 'whatsapp_business_account') return NextResponse.json({ ok: true })

  await connectDB()
  let statuses = 0
  let inbound = 0
  for (const entry of body.entry ?? []) {
    for (const change of entry.changes ?? []) {
      const v = change.value ?? {}
      try {
        if (change.field === 'messages') {
          // Events for another number on the same account are not this CRM's.
          if (settings.phoneNumberId && v.metadata?.phone_number_id && v.metadata.phone_number_id !== settings.phoneNumberId) continue
          for (const st of v.statuses ?? []) if (await applyStatus(st)) statuses++
          for (const m of v.messages ?? []) if (await recordInbound(m, v.contacts ?? [])) inbound++
        } else if (change.field === 'message_template_status_update' || change.field === 'message_template_quality_update' || change.field === 'template_category_update') {
          invalidateTemplateStatuses()
        }
      } catch (err) {
        console.error('[webhooks/whatsapp] event failed', change.field, err)
      }
    }
  }
  return NextResponse.json({ ok: true, statuses, inbound })
}

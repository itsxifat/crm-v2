export const dynamic = 'force-dynamic'
import { NextResponse } from 'next/server'
import connectDB from '@/lib/mongodb'
import { getPhoneSettings } from '@/lib/integrations/settings'
import { verifySignature } from '@/lib/integrations/signature'
import { upsertEnvoCall } from '@/lib/telephony/calllog'

const reply = (body, status = 200) => NextResponse.json(body, { status })

// POST /api/webhooks/envo-calls — Envo's call webhook (Envo → Integrations → Webhooks,
// event "call ended"), signed X-Envo-Signature: t=…,v1=HMAC-SHA256("t.body") with the
// whsec_ secret Envo shows. Optional: without it the call log still fills from Envo's
// call records every minute; with it, a call is in the log as soon as it ends.
export async function POST(request) {
  const raw = await request.text()
  try {
    await connectDB()
    const settings = await getPhoneSettings()
    if (!settings.webhookSecret) return reply({ error: 'Call webhooks are not set up in the CRM (Configuration → Calling)' }, 503)
    if (!verifySignature(raw, request.headers.get('x-envo-signature'), settings.webhookSecret)) {
      return reply({ error: 'Invalid signature' }, 401)
    }
    let event
    try { event = JSON.parse(raw) } catch { return reply({ error: 'Invalid JSON' }, 400) }
    // Envo's "Send test" sends a made-up call: answer it, keep nothing.
    if (event?.test) return reply({ ok: true, test: true })
    if (event?.event !== 'call.ended') return reply({ ok: true, ignored: event?.event ?? null })
    const result = await upsertEnvoCall(event)
    return reply({ ok: true, result })
  } catch (err) {
    console.error('[POST /api/webhooks/envo-calls]', err)
    return reply({ error: 'Internal server error' }, 500)
  }
}

export const dynamic = 'force-dynamic'
import { NextResponse } from 'next/server'
import { findDocLink, publicDocumentView, recordDocView } from '@/lib/whatsapp/documents'
import { clientIpFromHeaders } from '@/lib/clientIp'
import { hit } from '@/lib/rateLimit'

const NOT_FOUND = { error: 'This link is not valid any more. Please ask us for a new one.' }

// GET /api/doc/:token — public: the invoice or quotation a client opens from a
// WhatsApp message (/doc/<token>), with its online payment and payment details.
export async function GET(request, { params }) {
  try {
    const ip = clientIpFromHeaders(h => request.headers.get(h)) ?? 'unknown'
    const rl = hit(`doc:view:${ip}`, 120, 60_000)
    if (!rl.ok) return NextResponse.json({ error: 'Too many requests. Please wait a moment.' }, { status: 429, headers: { 'Retry-After': String(rl.retryAfter) } })

    const link = await findDocLink(params.token)
    if (!link) return NextResponse.json(NOT_FOUND, { status: 404 })
    const view = await publicDocumentView(link)
    if (!view) return NextResponse.json(NOT_FOUND, { status: 404 })
    recordDocView(link).catch(() => {})
    return NextResponse.json({ data: view })
  } catch (err) {
    console.error('[GET /api/doc/:token]', err)
    return NextResponse.json({ error: 'Something went wrong. Please try again.' }, { status: 500 })
  }
}

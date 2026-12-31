export const dynamic = 'force-dynamic'
import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { saveUpload, sniffFileType } from '@/lib/uploads'
import { setNewYearImage, MAX_IMAGE } from '@/lib/whatsapp/newYear'

const forbidden = () => NextResponse.json({ error: 'Forbidden' }, { status: 403 })

// POST /api/whatsapp/new-year/image  (multipart, field "file") — send this picture instead of the CRM's card.
export async function POST(request) {
  try {
    const session = await getServerSession(authOptions)
    if (!session || session.user.role !== 'SUPER_ADMIN') return forbidden()
    const file = (await request.formData()).get('file')
    if (!file || typeof file === 'string') return NextResponse.json({ error: 'No picture chosen' }, { status: 400 })
    if (file.size > MAX_IMAGE) return NextResponse.json({ error: 'The picture is over 5 MB, the most WhatsApp takes' }, { status: 422 })
    const type = sniffFileType(Buffer.from(await file.slice(0, 16).arrayBuffer()))
    if (!['image/jpeg', 'image/png'].includes(type?.mime)) return NextResponse.json({ error: 'WhatsApp takes JPG or PNG pictures only' }, { status: 422 })
    const saved = await saveUpload(file, { bucket: 'whatsapp', maxSize: MAX_IMAGE })
    if (saved.error) return NextResponse.json({ error: saved.error }, { status: saved.status })
    await setNewYearImage(saved.url)
    return NextResponse.json({ data: { url: saved.url } }, { status: 201 })
  } catch (err) {
    console.error('[POST /api/whatsapp/new-year/image]', err)
    return NextResponse.json({ error: 'Upload failed' }, { status: 500 })
  }
}

// DELETE /api/whatsapp/new-year/image — back to the CRM's card.
export async function DELETE() {
  try {
    const session = await getServerSession(authOptions)
    if (!session || session.user.role !== 'SUPER_ADMIN') return forbidden()
    await setNewYearImage(null)
    return NextResponse.json({ data: { ok: true } })
  } catch (err) {
    console.error('[DELETE /api/whatsapp/new-year/image]', err)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}

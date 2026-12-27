export const dynamic = 'force-dynamic'
import { NextResponse } from 'next/server'
import { DetailsRequest } from '@/models'
import { saveUpload } from '@/lib/uploads'
import { openDetailsLink, MAX_UPLOADS } from '@/lib/details/service'

// POST /api/my-details/:token/upload — public: a photo or document for the details form.
// The file is kept against this link; only its own files can be saved with it.
export async function POST(request, { params }) {
  try {
    const { link } = await openDetailsLink(params.token)
    const form = await request.formData().catch(() => null)
    const file = form?.get('file')
    if (!file || typeof file === 'string') return NextResponse.json({ error: 'Choose a file' }, { status: 400 })
    if ((link.uploads?.length ?? 0) >= MAX_UPLOADS) return NextResponse.json({ error: 'Too many files for this link. Please ask us for a new one.' }, { status: 429 })
    const saved = await saveUpload(file, { bucket: 'onboarding', maxSize: 10 * 1024 * 1024 })
    if (saved.error) return NextResponse.json({ error: saved.error }, { status: saved.status })
    if (form.get('as') === 'photo' && saved.url.endsWith('.pdf')) return NextResponse.json({ error: 'A photo must be a JPG, PNG or WebP picture' }, { status: 422 })
    await DetailsRequest.updateOne({ _id: link._id }, { $push: { uploads: saved.url } })
    return NextResponse.json({ url: saved.url }, { status: 201 })
  } catch (err) {
    if (err?.status) return NextResponse.json({ error: err.message }, { status: err.status })
    console.error('[POST /api/my-details/:token/upload]', err)
    return NextResponse.json({ error: 'The file could not be uploaded. Please try again.' }, { status: 500 })
  }
}

/**
 * lib/support/files.js — SERVER-ONLY: files attached to tickets.
 *
 * Kept in storage/uploads/support/<uuid>, a folder the general /uploads route does not
 * know, so the only way to a file is GET /api/support/files/<id>, which checks that the
 * person may see the message it belongs to.
 */
import path from 'path'
import { randomUUID } from 'crypto'
import { mkdir, readFile, unlink, writeFile } from 'fs/promises'
import { UPLOAD_ROOT, sniffFileType } from '@/lib/uploads'
import { sanitizeFilename } from '@/lib/mail/uploads'
import { filesProblem } from './constants'

const ROOT = path.join(UPLOAD_ROOT, 'support')
const KEY  = /^[a-f0-9-]{36}$/

/** The files of a submitted form: { files } or { error }. */
export function filesOf(form) {
  const files = form.getAll('files').filter(f => f && typeof f !== 'string' && (f.size || f.name))
  const error = filesProblem(files.map(f => ({ name: sanitizeFilename(f.name), size: f.size })))
  return error ? { error } : { files }
}

/** Store them → what goes on the message. Nothing is left behind when one fails. */
export async function storeFiles(files) {
  const stored = []
  try {
    if (files.length) await mkdir(ROOT, { recursive: true })
    for (const f of files) {
      const bytes = Buffer.from(await f.arrayBuffer())
      const key = randomUUID()
      stored.push({ key, name: sanitizeFilename(f.name), size: bytes.length, type: sniffFileType(bytes)?.mime ?? 'application/octet-stream' })
      await writeFile(path.join(ROOT, key), bytes)
    }
    return stored
  } catch (err) {
    await dropFiles(stored)
    throw err
  }
}

export async function dropFiles(files) {
  await Promise.all((files ?? []).map(f => (KEY.test(f.key) ? unlink(path.join(ROOT, f.key)).catch(() => {}) : null)))
}

/** The bytes of a stored file, or null when it is gone. */
export async function readStored(key) {
  if (!KEY.test(String(key ?? ''))) return null
  try { return await readFile(path.join(ROOT, key)) } catch { return null }
}

/** Pictures and PDFs (by their bytes) open in the browser; anything else is only ever downloaded. */
export function fileHeaders(file) {
  const shown = file.type !== 'application/octet-stream'
  return {
    'Content-Type': file.type,
    'Content-Disposition': `${shown ? 'inline' : 'attachment'}; filename="${file.name.replace(/[^\x20-\x7e]|["\\]/g, '_')}"; filename*=UTF-8''${encodeURIComponent(file.name).replace(/['()*]/g, c => `%${c.charCodeAt(0).toString(16).toUpperCase()}`)}`,
    'X-Content-Type-Options': 'nosniff',
    'Cache-Control': 'private, max-age=3600',
    ...(file.type === 'application/pdf' ? {} : { 'Content-Security-Policy': "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox" }),
  }
}

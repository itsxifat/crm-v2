/**
 * lib/whatsapp/newYear.js — SERVER-ONLY. The New Year greeting (template enf_new_year): one
 * WhatsApp message with a picture to every customer, lead, employee and freelancer.
 *
 * Sent by a Super Admin from System → New Year message, at once or at a chosen time.
 * Each phone number gets it once a year, however often Send is pressed and in however many
 * lists the person is: dedupeKey new_year:<year>:<number>. Numbers it failed for are tried
 * again by the next Send; people who stopped business messages on WhatsApp are left out.
 *
 * The rows wait in the outbox (WhatsAppMessage QUEUED, nextAttemptAt = the chosen time) and
 * lib/whatsapp/worker.js sends them. The picture is uploaded to Meta when Send is pressed.
 */
import path from 'node:path'
import { readFile, access } from 'node:fs/promises'
import connectDB from '@/lib/mongodb'
import { Client, User, Lead, Employee, Freelancer, Setting, WhatsAppMessage } from '@/models'
import { UPLOAD_ROOT, sniffFileType } from '@/lib/uploads'
import { DHAKA_OFFSET_MS } from '@/lib/dhakaTime'
import { getWhatsAppSettings, whatsAppReady } from './settings'
import { uploadMedia, friendlyGraphError } from './graph'
import { templateName, templateBody, renderBody, cleanParam } from './templates'
import { templateContext } from './documents'
import { templateStatuses, dispatchQueued, createAndSend } from './outbox'
import { pickWhatsAppNumber, toWhatsAppNumber, displayNumber } from './phone'

const KEY = 'new_year'
const KIND = 'NEW_YEAR'
const IMAGE_SETTING = 'whatsapp_new_year_image'
export const MAX_IMAGE = 5 * 1024 * 1024
const MAX_AHEAD_MS = 14 * 86_400_000

const httpError = (status, message) => Object.assign(new Error(message), { status })

/** The year being greeted: from July on, the coming one. */
export function greetingYear(now = new Date()) {
  const d = new Date(now.getTime() + DHAKA_OFFSET_MS)
  return d.getUTCFullYear() + (d.getUTCMonth() >= 6 ? 1 : 0)
}

const keyOf = (year, number) => `${KEY}:${year}:${number}`
const rowsOf = (year) => ({ dedupeKey: { $regex: `^${KEY}:${year}:` } })

// ─── Who gets it ─────────────────────────────────────────────────────────────

// In this order: someone in two lists is greeted under the first.
export const GROUPS = [
  { id: 'employees',   label: 'Employees' },
  { id: 'freelancers', label: 'Freelancers and agencies' },
  { id: 'customers',   label: 'Customers' },
  { id: 'leads',       label: 'Leads' },
  { id: 'lostLeads',   label: 'Lost leads' },
]
export const GROUP_IDS = GROUPS.map(g => g.id)

async function loadPeople() {
  const user = { path: 'userId', select: 'name phone isActive' }
  const [employees, partners, clients, leads] = await Promise.all([
    Employee.find({ resigned: { $ne: true } }).select('userId phone secondaryPhone').populate(user).lean(),
    Freelancer.find({ disabledAt: null }).select('userId type agencyInfo contactPerson').populate(user).lean(),
    // Envo / NCOM accounts are those products' users, not customers (models/Client.js).
    Client.find({ kind: { $ne: 'PRODUCT_USER' }, isActive: { $ne: false } }).select('userId company contactPerson companyPhone altPhone').populate(user).lean(),
    Lead.find().select('name company phone alternativePhone status').lean(),
  ])
  const working = (r) => r.userId && r.userId.isActive !== false
  return {
    employees: employees.filter(working).map(e => ({ name: e.userId.name, numbers: [e.userId.phone, e.phone, e.secondaryPhone] })),
    freelancers: partners.filter(working).map(p => ({
      name: (p.type === 'AGENCY' && p.contactPerson?.name) || p.userId.name,
      numbers: p.type === 'AGENCY' ? [p.contactPerson?.phone, p.userId.phone, p.agencyInfo?.phone] : [p.userId.phone],
    })),
    customers: clients.map(c => ({ name: c.contactPerson || c.userId?.name || c.company, detail: c.company, clientId: c._id, numbers: [c.userId?.phone, c.companyPhone, c.altPhone] })),
    leads: leads.filter(l => l.status !== 'LOST').map(l => ({ name: l.name, detail: l.company, numbers: [l.phone, l.alternativePhone] })),
    lostLeads: leads.filter(l => l.status === 'LOST').map(l => ({ name: l.name, detail: l.company, numbers: [l.phone, l.alternativePhone] })),
  }
}

/**
 * Everyone, once per number: [{ group, name, detail, number, clientId }], plus how many
 * records of each group have no usable number and how many are already in another list.
 */
export async function newYearAudience() {
  await connectDB()
  const [people, stopped] = await Promise.all([
    loadPeople(),
    WhatsAppMessage.distinct('to', { direction: 'OUT', 'error.code': '131050' }),
  ])
  const out = []
  const skipped = {}
  const taken = new Set()
  const optedOut = new Set(stopped)
  for (const { id } of GROUPS) {
    const s = skipped[id] = { noNumber: 0, repeated: 0, stopped: 0 }
    for (const p of people[id]) {
      const number = pickWhatsAppNumber(p.numbers.filter(Boolean))
      if (!number) s.noNumber++
      else if (optedOut.has(number)) s.stopped++
      else if (taken.has(number)) s.repeated++
      else {
        taken.add(number)
        out.push({ group: id, number, name: p.name || null, detail: p.detail && p.detail !== p.name ? p.detail : null, clientId: p.clientId ?? null })
      }
    }
  }
  return { people: out, skipped }
}

// ─── The picture ─────────────────────────────────────────────────────────────

async function savedImage(year) {
  const row = await Setting.findOne({ key: IMAGE_SETTING }).lean()
  let v = null
  try { v = row?.value ? JSON.parse(row.value) : null } catch { v = null }
  return v?.year === year ? v : null
}

/** { url, file, custom } of the picture that goes out: the uploaded one, else the CRM's card for that year. */
async function currentImage(year) {
  const saved = await savedImage(year)
  if (saved) return { url: saved.url, file: path.join(UPLOAD_ROOT, 'whatsapp', path.basename(saved.url)), custom: true }
  const name = `new-year-${year}.png`
  const file = path.join(process.cwd(), 'public', 'whatsapp', name)
  try { await access(file) } catch { return null }
  return { url: `/whatsapp/${name}`, file, custom: false }
}

/** Use an uploaded picture (saveUpload url), or null to go back to the CRM's card. */
export async function setNewYearImage(url) {
  await connectDB()
  if (!url) return Setting.deleteOne({ key: IMAGE_SETTING })
  return Setting.findOneAndUpdate({ key: IMAGE_SETTING },
    { key: IMAGE_SETTING, value: JSON.stringify({ year: greetingYear(), url }), group: 'whatsapp' }, { upsert: true })
}

async function uploadPicture(settings, year) {
  const image = await currentImage(year)
  if (!image) throw httpError(409, `Add a picture for ${year} first`)
  let bytes
  try { bytes = await readFile(image.file) } catch { throw httpError(409, 'The picture could not be read. Upload it again.') }
  const type = sniffFileType(bytes)
  if (!['image/jpeg', 'image/png'].includes(type?.mime)) throw httpError(422, 'WhatsApp takes JPG or PNG pictures only')
  try {
    return await uploadMedia(settings, { bytes, mime: type.mime, filename: path.basename(image.file) })
  } catch (err) { throw httpError(502, `Meta did not take the picture: ${friendlyGraphError(err)}`) }
}

// ─── The screen ──────────────────────────────────────────────────────────────

/** Why nothing can be sent; `waiting`: Meta still reviews the template, so only scheduling is possible. */
async function readiness(settings) {
  if (!whatsAppReady(settings)) return { problem: 'WhatsApp is switched off or not connected (Configuration → WhatsApp).', waiting: false, status: 'UNKNOWN' }
  const st = await templateStatuses(settings)
  if (st.error) return { problem: st.error, waiting: false, status: 'UNKNOWN' }
  const t = st.templates[KEY]
  if (t.status === 'APPROVED') return { problem: null, waiting: false, status: t.status }
  if (t.status === 'PENDING' || t.status === 'IN_APPEAL') return { problem: null, waiting: true, status: t.status }
  const why = t.status === 'MISSING' ? 'The message is not submitted to Meta yet (Configuration → WhatsApp → Message templates).'
    : t.status === 'REJECTED' ? `Meta rejected the message${t.reason ? ` (${t.reason})` : ''}.`
      : `The message is ${t.status.toLowerCase().replace(/_/g, ' ')} at Meta.`
  return { problem: why, waiting: false, status: t.status }
}

export async function newYearOverview() {
  await connectDB()
  const settings = await getWhatsAppSettings()
  const year = greetingYear()
  const [ready, ctx, image, audience, rows] = await Promise.all([
    readiness(settings), templateContext(settings), currentImage(year), newYearAudience(),
    WhatsAppMessage.find(rowsOf(year)).select('to toName status error scheduledFor sentAt deliveredAt readAt').sort({ createdAt: 1 }).lean(),
  ])
  const byNumber = new Map(rows.map(r => [r.to, r]))
  const counts = {}
  for (const r of rows) counts[r.status] = (counts[r.status] ?? 0) + 1
  const queued = rows.filter(r => r.status === 'QUEUED')
  return {
    year,
    ...ready,
    text: renderBody(templateBody(KEY, ctx), ['Rahim Uddin', String(year)]),
    image: image && { url: image.url, custom: image.custom },
    groups: GROUPS.map(g => ({ ...g, ...audience.skipped[g.id] })),
    people: audience.people.map(p => {
      const row = byNumber.get(p.number)
      return { group: p.group, name: p.name, detail: p.detail, number: p.number, shown: displayNumber(p.number), status: row?.status ?? null, error: row?.status === 'FAILED' ? (row.error?.message ?? null) : null }
    }),
    sent: rows.length ? { total: rows.length, counts, scheduledFor: queued.find(r => r.scheduledFor)?.scheduledFor ?? null } : null,
  }
}

// ─── Sending ─────────────────────────────────────────────────────────────────

const paramsFor = (name, year) => [cleanParam(name || 'there', 60), String(year)]

/** One message to a number typed in, to see how it looks. Does not count as that person's greeting. */
export async function sendNewYearTest({ to, name, userId }) {
  const number = toWhatsAppNumber(to)
  if (!number) throw httpError(422, 'Enter a WhatsApp number, e.g. 01712345678')
  const settings = await getWhatsAppSettings()
  const ready = await readiness(settings)
  if (ready.problem) throw httpError(409, ready.problem)
  if (ready.waiting) throw httpError(409, 'Meta has not approved the message yet, so a test cannot be sent')
  const year = greetingYear()
  const { row } = await createAndSend({
    kind: KIND, key: KEY, to: number, toName: name, params: paramsFor(name, year),
    headerImage: await uploadPicture(settings, year), userId, settings,
  })
  if (row.status === 'FAILED') throw httpError(502, row.error?.message || 'WhatsApp did not take the message')
  return { number: displayNumber(number) }
}

/**
 * Queue the greeting for the chosen groups, less the numbers in `exclude`.
 * @param {Date|null} at  when to send; null = now
 */
export async function sendNewYear({ groups, exclude = [], at = null, userId }) {
  const settings = await getWhatsAppSettings()
  const ready = await readiness(settings)
  if (ready.problem) throw httpError(409, ready.problem)
  if (ready.waiting && !at) throw httpError(409, 'Meta has not approved the message yet. Choose a time, and it goes out then once approved.')
  if (at && at.getTime() < Date.now() - 60_000) throw httpError(422, 'That time has passed')
  if (at && at.getTime() > Date.now() + MAX_AHEAD_MS) throw httpError(422, 'Choose a time within the next 14 days')

  const year = greetingYear()
  const left = new Set(exclude)
  const chosen = (await newYearAudience()).people.filter(p => groups.includes(p.group) && !left.has(p.number))
  // A failed one is tried again: its old row stays in the log without the key.
  const existing = await WhatsAppMessage.find(rowsOf(year)).select('to status').lean()
  const done = new Set(existing.filter(r => r.status !== 'FAILED').map(r => r.to))
  const people = chosen.filter(p => !done.has(p.number))
  if (!people.length) throw httpError(409, chosen.length ? 'Everyone chosen already has it' : 'Nobody is chosen')

  const headerImage = await uploadPicture(settings, year)
  const ctx = await templateContext(settings)
  const body = templateBody(KEY, ctx)
  await WhatsAppMessage.updateMany({ ...rowsOf(year), status: 'FAILED', to: { $in: people.map(p => p.number) } }, { $unset: { dedupeKey: 1 } })
  let queued
  try {
    queued = (await WhatsAppMessage.insertMany(people.map(p => {
      const params = paramsFor(p.name, year)
      return {
        direction: 'OUT', kind: KIND, trigger: 'MANUAL', to: p.number, toName: p.name, clientId: p.clientId,
        template: { name: templateName(settings.templatePrefix, KEY), language: settings.language, params, headerImage },
        text: renderBody(body, params),
        status: 'QUEUED', nextAttemptAt: at, scheduledFor: at,
        dedupeKey: keyOf(year, p.number), createdBy: userId,
      }
    }), { ordered: false })).length
  } catch (err) {
    // Send pressed twice at once: the other request wrote those numbers.
    if (err?.code !== 11000) throw err
    queued = err.insertedDocs?.length ?? err.result?.insertedCount ?? 0
  }
  if (!at) dispatchQueued({ limit: queued + 20 }).catch(err => console.error('[new-year] sending the queue failed', err?.message))
  return { queued, already: chosen.length - people.length }
}

/** Take back what has not gone out yet. */
export async function cancelNewYear() {
  await connectDB()
  const res = await WhatsAppMessage.deleteMany({ ...rowsOf(greetingYear()), status: 'QUEUED' })
  return { cancelled: res.deletedCount }
}

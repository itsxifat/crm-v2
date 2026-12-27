/**
 * lib/details/service.js — SERVER-ONLY. Missing details of employees, freelancers and
 * agencies: who has gaps, the personal link that lets them fill the gaps in
 * (/my-details/<token>), and saving what they enter onto their account.
 *
 * The link lets its holder change where the person is paid, so:
 *  - it works for 7 days, one link per person, and a new one switches off the old one;
 *  - it never shows a full account, ID or phone number, only the last digits;
 *  - it closes once nothing is missing (staff send a new one to change something later);
 *  - a changed payout account is reported to the person (bell, email) and to staff.
 */
import crypto from 'node:crypto'
import mongoose from 'mongoose'
import connectDB from '@/lib/mongodb'
import { User, Employee, Freelancer, DetailsRequest, WhatsAppMessage } from '@/models'
import { calcProfileCompletion } from '@/models/Employee'
import { calcFreelancerProfileCompletion } from '@/models/Freelancer'
import { canDo } from '@/lib/rbac'
import { maskDoc, maskIdentity, maskPhone, EMPLOYEE_PII, FREELANCER_PII } from '@/lib/pii'
import { isValidObjectId } from '@/lib/objectId'
import { createNotification } from '@/lib/createNotification'
import {
  appBaseUrl, sendPayoutChangedEmail, sendProfileCompleteToHR, sendFreelancerKycSubmittedToAdmin,
} from '@/lib/mailer'
import { getCompanyProfile } from '@/lib/finance/settings'
import { sendProfileReviewWhatsApp } from '@/lib/whatsapp'
import { sendDetailsWhatsApp, detailsWhatsAppProblem } from '@/lib/whatsapp/accounts'
import { pickWhatsAppNumber, displayNumber, toWhatsAppNumber, isMobile } from '@/lib/whatsapp/phone'
import { fieldsOf, missingFields, missingForChat, missingLabels, payoutComplete, checkDetails, KIND_LABELS, FIELDS } from './fields'

const LINK_DAYS = 7
const TOKEN_RE = /^[A-Za-z0-9_-]{43}$/
export const MAX_UPLOADS = 20

const httpError = (status, message, extra = {}) => Object.assign(new Error(message), { status, ...extra })
export const detailsUrl = (token) => `${appBaseUrl()}/my-details/${token}`

// ─── People ──────────────────────────────────────────────────────────────────

// Who may ask, and who may look, per kind.
const MANAGE_PERM = { EMPLOYEE: 'hr.employees.update', FREELANCER: 'hr.freelancers.manage', AGENCY: 'hr.agencies.manage' }
const VIEW_PERM = { ...MANAGE_PERM, EMPLOYEE: 'hr.employees.view' }

export const canManageKind = (session, kind) => canDo(session, MANAGE_PERM[kind])
export const canViewKind = (session, kind) => canDo(session, VIEW_PERM[kind])
export const managedKinds = (session) => Object.keys(MANAGE_PERM).filter(k => canManageKind(session, k))

/**
 * Whoever holds the link can set the payout account and ID numbers, so only staff who
 * may see those unmasked can copy it (the rule the edit forms follow too).
 */
export const canCopyLink = (session) => canDo(session, 'pii.financial.view') && canDo(session, 'pii.identity.view')

const USER_FIELDS = 'name email phone avatar isActive role'
const EMPLOYEE_FIELDS = 'userId employeeId designation department phone secondaryPhone address emergencyContacts nidNumber passportNumber tin photo documents gender dateOfBirth nationality maritalStatus bloodGroup resigned paymentMethod'
const PARTNER_FIELDS = 'userId type disabledAt skills address nidNumber passportNumber tin bin photo documents agencyInfo contactPerson paymentMethod'

/** One person as this module works with them. `rec` is lean, with userId populated. */
function toPerson(kind, rec) {
  const user = rec.userId ?? {}
  const agency = kind === 'AGENCY'
  const values = {
    payout:         rec.paymentMethod ?? null,
    phone:          user.phone || (kind === 'EMPLOYEE' ? rec.phone : null) || null,
    address:        rec.address || (agency ? rec.agencyInfo?.address : null) || null,
    nidNumber:      rec.nidNumber ?? null,
    passportNumber: rec.passportNumber ?? null,
    tin:            rec.tin ?? null,
    photo:          rec.photo ?? null,
    documents:      rec.documents ?? [],
    ...(kind === 'EMPLOYEE' ? {
      emergencyContacts: (rec.emergencyContacts ?? []).filter(c => c?.name || c?.phone),
      gender: rec.gender ?? null, dateOfBirth: rec.dateOfBirth ?? null, nationality: rec.nationality ?? null,
      maritalStatus: rec.maritalStatus ?? null, bloodGroup: rec.bloodGroup ?? null,
    } : { skills: rec.skills ?? null }),
    ...(agency ? {
      agencyName: rec.agencyInfo?.agencyName ?? null, contactName: rec.contactPerson?.name ?? null,
      contactPhone: rec.contactPerson?.phone ?? null, bin: rec.bin ?? null,
    } : {}),
  }
  // The person's own numbers only: a shared office number must not get a link like this.
  const numbers = agency
    ? [rec.contactPerson?.phone, user.phone, rec.agencyInfo?.phone]
    : [user.phone, rec.phone, rec.secondaryPhone]
  return {
    kind,
    id:       String(rec._id),
    userId:   user._id ? String(user._id) : null,
    role:     user.role ?? null,
    email:    user.email ?? null,
    name:     (agency && rec.agencyInfo?.agencyName) || user.name || 'No name',
    greeting: (agency && rec.contactPerson?.name) || user.name || null,
    subtitle: kind === 'EMPLOYEE'
      ? [rec.employeeId, rec.designation || rec.department].filter(Boolean).join(' · ')
      : agency ? (rec.contactPerson?.name ?? '') : (rec.skills ?? ''),
    avatar:   user.avatar ?? rec.photo ?? null,
    active:   user.isActive !== false && !!user._id && !rec.resigned && !rec.disabledAt,
    number:   pickWhatsAppNumber(numbers.filter(Boolean)),
    values,
    missing:  missingFields(kind, values),
  }
}

export async function loadPeople(kinds) {
  await connectDB()
  const populate = { path: 'userId', select: USER_FIELDS }
  const partnerTypes = kinds.filter(k => k !== 'EMPLOYEE')
  const [employees, partners] = await Promise.all([
    kinds.includes('EMPLOYEE') ? Employee.find({ resigned: { $ne: true } }).select(EMPLOYEE_FIELDS).populate(populate).lean() : [],
    partnerTypes.length ? Freelancer.find({ type: { $in: partnerTypes }, disabledAt: null }).select(PARTNER_FIELDS).populate(populate).lean() : [],
  ])
  return [
    ...employees.map(e => toPerson('EMPLOYEE', e)),
    ...partners.map(p => toPerson(p.type, p)),
  ].filter(p => p.active)
}

/** One person by kind and record id (Employee, or Freelancer for freelancers and agencies). */
export async function loadPerson(kind, id) {
  if (!isValidObjectId(id)) return null
  await connectDB()
  const populate = { path: 'userId', select: USER_FIELDS }
  if (kind === 'EMPLOYEE') {
    const rec = await Employee.findById(id).select(EMPLOYEE_FIELDS).populate(populate).lean()
    return rec ? toPerson('EMPLOYEE', rec) : null
  }
  const rec = await Freelancer.findById(id).select(PARTNER_FIELDS).populate(populate).lean()
  return rec ? toPerson(rec.type, rec) : null
}

// ─── The latest link of each person ──────────────────────────────────────────

/**
 * How far the latest link got: NONE, SENDING, FAILED, SENT, DELIVERED, READ, COPIED,
 * OPENED, PARTLY (saved, something still missing), DONE, EXPIRED.
 */
function progress(req, message) {
  if (!req) return { state: 'NONE', at: null }
  if (req.status === 'DONE') return { state: 'DONE', at: req.doneAt, unchanged: !req.changed?.length }
  if (req.expiresAt < new Date()) return { state: 'EXPIRED', at: req.expiresAt, saved: !!req.savedAt }
  if (req.savedAt) return { state: 'PARTLY', at: req.savedAt }
  if (req.openedAt) return { state: 'OPENED', at: req.openedAt }
  if (!req.messageId) return { state: 'COPIED', at: req.createdAt }
  if (message?.status === 'FAILED') return { state: 'FAILED', at: message.failedAt ?? req.createdAt, error: message.error?.message ?? null }
  if (message?.status === 'READ') return { state: 'READ', at: message.readAt }
  if (message?.status === 'DELIVERED') return { state: 'DELIVERED', at: message.deliveredAt }
  if (message?.status === 'SENT') return { state: 'SENT', at: message.sentAt }
  return { state: 'SENDING', at: req.createdAt }
}

/** Map userId → progress of their latest link. */
export async function progressOf(userIds) {
  const rows = await DetailsRequest.aggregate([
    { $match: { userId: { $in: userIds.filter(Boolean).map(id => new mongoose.Types.ObjectId(id)) } } },
    { $sort: { createdAt: -1 } },
    { $group: { _id: '$userId', doc: { $first: '$$ROOT' } } },
    { $project: { 'doc.token': 0 } },
  ])
  const messages = await WhatsAppMessage.find({ _id: { $in: rows.map(r => r.doc.messageId).filter(Boolean) } })
    .select('status error sentAt deliveredAt readAt failedAt').lean()
  const byId = new Map(messages.map(m => [String(m._id), m]))
  return new Map(rows.map(r => [String(r._id), progress(r.doc, byId.get(String(r.doc.messageId)))]))
}

/** One row for the staff screens. */
export function personJson(p, prog, { seeContact = false } = {}) {
  const shown = p.number ? displayNumber(p.number) : null
  return {
    kind: p.kind, kindLabel: KIND_LABELS[p.kind], id: p.id, name: p.name, subtitle: p.subtitle, avatar: p.avatar,
    number: shown ? (seeContact ? shown : maskPhone(shown)) : null,
    missing: p.missing, missingLabels: missingLabels(p.missing),
    progress: prog ?? { state: 'NONE', at: null },
  }
}

/** Their payout details for staff: numbers masked without pii.financial.view. */
export function payoutForStaff(session, p) {
  if (!payoutComplete(p.values.payout)) return null
  const doc = { paymentMethod: JSON.parse(JSON.stringify(p.values.payout)) }
  return maskDoc(session, doc, p.kind === 'EMPLOYEE' ? EMPLOYEE_PII : FREELANCER_PII).paymentMethod
}

// ─── Making and sending the link ─────────────────────────────────────────────

/** A new link; the person's older link stops working. */
async function makeLink(person, staffId) {
  const doc = {
    token:     crypto.randomBytes(32).toString('base64url'),
    kind:      person.kind,
    refId:     person.id,
    userId:    person.userId,
    expiresAt: new Date(Date.now() + LINK_DAYS * 86_400_000),
    missing:   person.missing,
    createdBy: staffId,
  }
  for (let i = 0; ; i++) {
    await DetailsRequest.updateMany({ userId: person.userId, status: 'ACTIVE' }, { $set: { status: 'REPLACED' } })
    try { return await DetailsRequest.create(doc) } catch (err) {
      // Two people pressed Send at once: replace the other link and try again.
      if (err?.code !== 11000 || i >= 3) throw err
    }
  }
}

/**
 * Send one person their link on WhatsApp: "missing details" when something is missing,
 * else "check your details". Throws { status, message } when it cannot be sent.
 * @param {boolean} sendNow false: queued, for a long list
 */
export async function sendDetailsLink({ person, staffId, sendNow = true }) {
  if (!person.active) throw httpError(409, 'This account is disabled')
  if (!person.number) throw httpError(422, 'No mobile number on file. Add one on their profile, or copy the link.')
  const kind = person.missing.length ? 'DETAILS_REQUEST' : 'DETAILS_UPDATE'
  // Asked before the link is made, so a message that cannot go out leaves the old link working.
  const problem = await detailsWhatsAppProblem(kind)
  if (problem) throw httpError(409, problem)
  const recent = await DetailsRequest.findOne({ userId: person.userId, status: 'ACTIVE', messageId: { $ne: null }, createdAt: { $gt: new Date(Date.now() - 60_000) } })
    .select('messageId').lean()
  if (recent && await WhatsAppMessage.exists({ _id: recent.messageId, status: { $ne: 'FAILED' } })) {
    throw httpError(429, 'Already sent a moment ago')
  }
  const link = await makeLink(person, staffId)
  const row = await sendDetailsWhatsApp({
    kind, to: person.number, name: person.greeting, relation: KIND_LABELS[person.kind].toLowerCase(),
    missing: missingForChat(person.missing), token: link.token, expiresAt: link.expiresAt,
    userId: person.userId, staffId, sendNow,
  })
  await DetailsRequest.updateOne({ _id: link._id }, { $set: { messageId: row._id } })
  if (row.status === 'FAILED') throw httpError(502, row.error?.message || 'WhatsApp did not take the message')
  return row
}

/** The person's working link, for staff to share another way. Made if there is none. */
export async function copyDetailsLink({ person, staffId }) {
  if (!person.active) throw httpError(409, 'This account is disabled')
  const active = await DetailsRequest.findOne({ userId: person.userId, status: 'ACTIVE', expiresAt: { $gt: new Date() } }).select('+token').lean()
  const link = active ?? await makeLink(person, staffId)
  return { url: detailsUrl(link.token), expiresAt: link.expiresAt }
}

// ─── What the link shows ─────────────────────────────────────────────────────

/** { link, person } of a working link; throws { status, message } otherwise. */
export async function openDetailsLink(token) {
  const bad = httpError(404, 'This link is not valid. Please ask us for a new one.')
  if (!TOKEN_RE.test(String(token ?? ''))) throw bad
  await connectDB()
  const link = await DetailsRequest.findOne({ token }).lean()
  if (!link) throw bad
  if (link.status === 'REPLACED') throw httpError(410, 'We sent you a newer link. Please open the latest message from us.', { state: 'REPLACED' })
  if (link.status === 'DONE') throw httpError(410, 'You have already sent us your details. If something has changed, please ask us for a new link.', { state: 'DONE' })
  if (link.expiresAt < new Date()) throw httpError(410, 'This link has expired. Please ask us for a new one.', { state: 'EXPIRED' })
  const person = await loadPerson(link.kind, link.refId)
  if (!person?.active || person.userId !== String(link.userId)) throw bad
  return { link, person }
}

function dobHint(v) {
  const d = v ? new Date(v) : null
  if (!d || Number.isNaN(d.getTime())) return null
  return `${d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', timeZone: 'UTC' })} ••••`
}

/** Payout details with every number cut to its last digits. */
function payoutHint(pm) {
  if (!payoutComplete(pm)) return null
  return pm.method === 'BANK'
    ? { method: 'BANK', bankName: pm.bank.bankName, accountName: pm.bank.accountName, accountNumber: maskIdentity(pm.bank.accountNumber), branch: pm.bank.branch ?? null }
    : { method: 'BKASH', accountType: pm.bkash.accountType, accountName: pm.bkash.accountName ?? null, accountNumber: maskPhone(pm.bkash.accountNumber) }
}

const ON_FILE = {
  payout:         payoutHint,
  phone:          maskPhone,
  contactPhone:   maskPhone,
  nidNumber:      maskIdentity,
  passportNumber: maskIdentity,
  tin:            maskIdentity,
  dateOfBirth:    dobHint,
  photo:          (v) => (v ? 'Added' : null),
  documents:      (v) => (v?.length ? v.map(d => d.name || FIELDS.documents.label) : null),
  emergencyContacts: (v) => (v?.length ? v.map(c => ({ name: c.name, relation: c.relation, phone: maskPhone(c.phone) })) : null),
}

/** Everything /my-details/<token> needs. No ids, no full numbers. */
export async function publicDetailsView({ link, person }) {
  const company = await getCompanyProfile().catch(() => null)
  return {
    company:   company?.name || 'Enfinito',
    kind:      person.kind,
    name:      person.greeting,
    agency:    person.kind === 'AGENCY' ? person.values.agencyName : null,
    expiresAt: link.expiresAt,
    savedAt:   link.savedAt,
    missing:   person.missing,
    onFile:    Object.fromEntries(fieldsOf(person.kind).map(k => {
      const v = person.values[k]
      return [k, v == null || v === '' ? null : ON_FILE[k] ? ON_FILE[k](v) : v]
    })),
  }
}

export async function markOpened(link) {
  if (!link.openedAt) await DetailsRequest.updateOne({ _id: link._id, openedAt: null }, { $set: { openedAt: new Date() } })
}

// ─── Saving what they entered ────────────────────────────────────────────────

/** Another account already signs in with this number (however it is written). */
async function phoneTaken(phone, userId) {
  const intl = toWhatsAppNumber(phone)
  const spellings = [phone, intl, `+${intl}`, ...(isMobile(intl) ? [intl.slice(2)] : [])]
  return User.exists({ _id: { $ne: userId }, phone: { $in: spellings } })
}

const plain = (sub) => (sub?.toObject ? sub.toObject() : sub ?? {})

/** The new payout details over the stored ones; the other method's details are kept. */
function mergePayout(stored, next) {
  const cur = plain(stored)
  return next.method === 'BANK'
    ? { method: 'BANK', bank: { ...next.bank, division: null }, bkash: cur.bkash ?? {} }
    : { method: 'BKASH', bank: cur.bank ?? {}, bkash: next.bkash }
}

const payoutKey = (pm) => {
  if (!payoutComplete(pm)) return null
  const b = pm.method === 'BANK' ? pm.bank : pm.bkash
  return [pm.method, b.bankName ?? '', String(b.accountNumber).replace(/\W/g, '')].join('|')
}

/**
 * Save the fields someone filled in through their link onto their account.
 * @param {object} input { [field]: value }, only what they changed; {} confirms all is right
 * @returns {Promise<{ done: boolean, missing: string[], changed: string[] }>}
 */
export async function saveDetails({ link, person, input }) {
  const { clean, errors } = checkDetails(person.kind, input)
  const files = new Set(link.uploads ?? [])
  if (clean.photo && (!files.has(clean.photo) || clean.photo.endsWith('.pdf'))) errors.photo = 'Upload the photo again'
  if (clean.documents && clean.documents.some(d => !files.has(d.url))) errors.documents = 'Upload the file again'
  if (clean.phone && await phoneTaken(clean.phone, person.userId)) errors.phone = 'This number is already used by another account. Please contact us.'
  if (Object.keys(errors).length) throw httpError(422, 'Please check the highlighted fields.', { errors })

  const changed = Object.keys(clean)
  if (!changed.length && person.missing.length) throw httpError(422, 'Fill in at least one detail first.')

  const employee = person.kind === 'EMPLOYEE'
  const rec = employee
    ? await Employee.findById(person.id).select('+paymentMethod')
    : await Freelancer.findById(person.id)
  const user = await User.findById(person.userId)
  if (!rec || !user) throw httpError(404, 'This link is not valid. Please ask us for a new one.')

  const before = payoutKey(plain(rec.paymentMethod))
  if (changed.length) {
    for (const key of ['address', 'nidNumber', 'passportNumber', 'tin', 'photo', 'skills', 'gender', 'nationality', 'maritalStatus', 'bloodGroup', 'bin']) {
      if (clean[key] !== undefined) rec[key] = clean[key]
    }
    // The form shows one emergency contact: it takes the first one's place, any others stay.
    if (clean.emergencyContacts) rec.emergencyContacts = [...clean.emergencyContacts, ...(rec.emergencyContacts ?? []).slice(1)]
    if (clean.dateOfBirth) rec.dateOfBirth = new Date(`${clean.dateOfBirth}T00:00:00.000Z`)
    if (clean.payout) rec.paymentMethod = mergePayout(rec.paymentMethod, clean.payout)
    // Files are added to the ones on file, never in place of them.
    if (clean.documents) rec.documents = [...(rec.documents ?? []).map(plain), ...clean.documents]
    if (clean.agencyName) rec.set('agencyInfo.agencyName', clean.agencyName)
    if (clean.contactName) rec.set('contactPerson.name', clean.contactName)
    if (clean.contactPhone) rec.set('contactPerson.phone', clean.contactPhone)

    if (clean.phone) user.phone = clean.phone
    if (clean.photo && !user.avatar) user.avatar = clean.photo
    if (user.isModified()) await user.save()
    // Accounts made by HR keep the number on the login only; the profile score reads this one.
    if (employee && user.phone && rec.phone !== user.phone && (clean.phone || !rec.phone)) rec.phone = user.phone

    const review = updateProfileScore(rec, employee)
    await rec.save()
    if (review) tellReviewers(person, rec, user).catch(err => console.error('[details] telling reviewers failed', err?.message))
  }

  const fresh = await loadPerson(person.kind, person.id)
  const done = !fresh.missing.length
  const now = new Date()
  await DetailsRequest.updateOne({ _id: link._id }, {
    $set: { savedAt: now, ...(done ? { status: 'DONE', doneAt: now } : {}) },
    $addToSet: { changed: { $each: changed } },
  })

  const after = payoutKey(fresh.values.payout)
  tellPeople({ link, person: fresh, changed, done, payoutChanged: !!after && after !== before, payoutReplaced: !!before && after !== before })
    .catch(err => console.error('[details] notifications failed', err?.message))
  return { done, missing: fresh.missing, changed }
}

/** The profile score and status, as when they edit their own profile. True: now ready for review. */
function updateProfileScore(rec, employee) {
  const pct = employee ? calcProfileCompletion(rec) : calcFreelancerProfileCompletion(rec)
  rec.profileCompletionPct = pct
  if (rec.profileStatus === 'APPROVED') return false
  const ready = pct === 100 && rec.profileStatus !== 'PENDING_APPROVAL'
  rec.profileStatus = pct === 100 ? 'PENDING_APPROVAL' : 'INCOMPLETE'
  return ready
}

/** The profile is complete for the first time: tell HR, as the profile pages do. */
async function tellReviewers(person, rec, user) {
  const staff = await User.find({ role: { $in: ['SUPER_ADMIN', 'MANAGER'] }, isActive: true }).select('name email phone').lean()
  for (const s of staff) {
    if (person.kind === 'EMPLOYEE') {
      sendProfileCompleteToHR({ to: s.email, employeeName: user.name, employeeEmail: user.email, profileUrl: `${appBaseUrl()}/admin/employees/${rec._id}` })
        .catch(err => console.error('[details] review email failed', err.message))
      if (s.phone) sendProfileReviewWhatsApp({ to: s.phone, hrName: s.name, employeeName: user.name, employeeEmail: user.email, employeeId: rec._id, userId: user._id })
    } else {
      sendFreelancerKycSubmittedToAdmin({
        to: s.email, freelancerName: user.name, freelancerEmail: user.email, isAgency: person.kind === 'AGENCY',
        reviewUrl: `${appBaseUrl()}${profilePath(person)}`,
      }).catch(err => console.error('[details] review email failed', err.message))
    }
  }
}

export const profilePath = (p) => `/admin/${p.kind === 'EMPLOYEE' ? 'employees' : p.kind === 'AGENCY' ? 'agencies' : 'freelancers'}/${p.id}`

async function tellPeople({ link, person, changed, done, payoutChanged, payoutReplaced }) {
  // Staff: whoever sent the link; Super Admins too when a payout account was replaced.
  const staff = new Set(link.createdBy ? [String(link.createdBy)] : [])
  if (payoutReplaced || !staff.size) {
    for (const u of await User.find({ role: 'SUPER_ADMIN', isActive: { $ne: false } }).select('_id').lean()) staff.add(String(u._id))
  }
  staff.delete(person.userId)
  const what = changed.length ? missingLabels(changed).join(', ') : null
  await createNotification({
    userId: [...staff],
    title: payoutReplaced ? `${person.name} changed their payout account`
      : what ? `${person.name} ${done ? 'filled in their details' : 'filled in some details'}` : `${person.name} confirmed their details`,
    message: [what ? `Updated: ${what}.` : 'Nothing has changed.', done ? null : `Still missing: ${missingLabels(person.missing).join(', ')}.`].filter(Boolean).join(' '),
    type: 'EMPLOYEE',
    link: profilePath(person),
  })

  // The person: if someone else used the link, this is how they find out.
  if (!payoutChanged) return
  const hint = payoutHint(person.values.payout)
  const account = hint.method === 'BANK' ? `${hint.bankName}, account ${hint.accountNumber}` : `bKash ${hint.accountNumber}`
  await createNotification({
    userId: person.userId,
    title: 'Your payout details were updated',
    message: `We will pay you to ${account}. If this was not you, tell us right away.`,
    type: 'PAYMENT',
    link: person.kind === 'EMPLOYEE' ? '/admin/profile' : '/freelancer/setup',
  })
  if (person.email) {
    await sendPayoutChangedEmail({ to: person.email, name: person.greeting, account, changedAt: new Date() })
  }
}

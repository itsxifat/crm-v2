/**
 * lib/details/fields.js — which details an employee, freelancer or agency must have on
 * file, what is missing, and how a value they type is checked. PURE module: the public
 * form, the staff screens and the server all use it.
 *
 * What counts as missing follows the profile completion scores in models/Employee.js and
 * models/Freelancer.js, plus payout details and a phone number.
 */
import { toWhatsAppNumber, isMobile } from '@/lib/whatsapp/phone'
import { BIN_REGEX, TIN_REGEX, normalizeBin } from '@/lib/tax/catalog'

export const KIND_LABELS = { EMPLOYEE: 'Employee', FREELANCER: 'Freelancer', AGENCY: 'Agency' }

// label: on screen. chat: in the WhatsApp message, in general words (several share one).
export const FIELDS = {
  payout:            { label: 'Payout details',        chat: 'payment details' },
  phone:             { label: 'Mobile number',         chat: 'contact details' },
  address:           { label: 'Address',               chat: 'address' },
  emergencyContacts: { label: 'Emergency contact',     chat: 'emergency contact' },
  agencyName:        { label: 'Agency name',           chat: 'agency details' },
  contactName:       { label: 'Contact person',        chat: 'contact person' },
  contactPhone:      { label: 'Contact phone',         chat: 'contact person' },
  nidNumber:         { label: 'NID number',            chat: 'identity details' },
  passportNumber:    { label: 'Passport number',       chat: 'identity details' },
  tin:               { label: 'e-TIN',                 chat: 'tax details' },
  bin:               { label: 'BIN',                   chat: 'tax details' },
  documents:         { label: 'Documents',             chat: 'documents' },
  photo:             { label: 'Photo',                 chat: 'photo' },
  skills:            { label: 'Skills',                chat: 'skills' },
  gender:            { label: 'Gender',                chat: 'personal details' },
  dateOfBirth:       { label: 'Date of birth',         chat: 'personal details' },
  nationality:       { label: 'Nationality',           chat: 'personal details' },
  maritalStatus:     { label: 'Marital status',        chat: 'personal details' },
  bloodGroup:        { label: 'Blood group',           chat: 'personal details' },
}

export const KIND_FIELDS = {
  EMPLOYEE: {
    needed:   ['payout', 'phone', 'address', 'emergencyContacts', 'nidNumber', 'documents', 'photo', 'gender', 'dateOfBirth', 'nationality', 'maritalStatus'],
    optional: ['passportNumber', 'tin', 'bloodGroup'],
  },
  FREELANCER: {
    needed:   ['payout', 'phone', 'address', 'nidNumber', 'documents', 'skills'],
    optional: ['passportNumber', 'tin', 'photo'],
  },
  AGENCY: {
    needed:   ['payout', 'agencyName', 'contactName', 'contactPhone', 'address', 'documents'],
    optional: ['tin', 'bin'],
  },
}

export const fieldsOf = (kind) => [...KIND_FIELDS[kind].needed, ...KIND_FIELDS[kind].optional]

export const GENDERS = [['MALE', 'Male'], ['FEMALE', 'Female'], ['OTHER', 'Other']]
export const MARITAL = [['SINGLE', 'Single'], ['MARRIED', 'Married'], ['DIVORCED', 'Divorced'], ['WIDOWED', 'Widowed']]
export const BLOOD_GROUPS = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-']
export const BKASH_TYPES = ['Personal', 'Agent', 'Merchant']
// The document types of each kind's own profile page.
const DOC_TYPES = {
  EMPLOYEE:   [['NID', 'NID'], ['PASSPORT', 'Passport'], ['BIRTH_CERTIFICATE', 'Birth certificate'], ['CV', 'CV / resume'], ['ACADEMIC', 'Academic certificate'], ['OTHER', 'Other']],
  FREELANCER: [['NID', 'NID'], ['PASSPORT', 'Passport'], ['CV', 'CV / resume'], ['PORTFOLIO', 'Portfolio'], ['OTHER', 'Other']],
  AGENCY:     [['TRADE_LICENSE', 'Trade licence'], ['TIN', 'TIN certificate'], ['NID', 'Owner’s NID'], ['OTHER', 'Other']],
}
export const docTypesOf = (kind) => DOC_TYPES[kind]
export const MAX_DOCUMENTS = 20

// ─── What is missing ─────────────────────────────────────────────────────────

/** Enough to pay someone: the fields the payout form requires. */
export function payoutComplete(pm) {
  if (pm?.method === 'BANK') return !!(pm.bank?.bankName && pm.bank?.accountName && pm.bank?.accountNumber)
  if (pm?.method === 'BKASH') return !!pm.bkash?.accountNumber
  return false
}

const filled = (v) => (Array.isArray(v) ? v.length > 0 : v instanceof Date ? true : !!String(v ?? '').trim())

/** The keys of the needed fields with nothing on file, payout first. */
export function missingFields(kind, values) {
  return KIND_FIELDS[kind].needed.filter(key => {
    if (key === 'payout') return !payoutComplete(values.payout)
    // Someone from abroad has a passport instead of an NID.
    if (key === 'nidNumber' && kind === 'FREELANCER') return !filled(values.nidNumber) && !filled(values.passportNumber)
    return !filled(values[key])
  })
}

export const missingLabels = (keys) => keys.map(k => FIELDS[k]?.label ?? k)

/** "payment details, address and documents" for the WhatsApp message. */
export function missingForChat(keys) {
  const words = [...new Set(keys.map(k => FIELDS[k]?.chat).filter(Boolean))]
  if (words.length < 2) return words[0] ?? 'a few details'
  return `${words.slice(0, -1).join(', ')} and ${words.at(-1)}`
}

// ─── Checking what someone typed ─────────────────────────────────────────────

const text = (v, max) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max)
const compact = (v) => String(v ?? '').replace(/[\s-]+/g, '')

/** A phone number as the CRM keeps it: 01712345678 for Bangladesh, +<code>… for others. null: not a number. */
export function cleanPhone(v) {
  const intl = toWhatsAppNumber(v)
  if (!intl) return null
  return isMobile(intl) ? intl.slice(2) : `+${intl}`
}

function checkPayout(v, errors) {
  if (v?.method === 'BKASH') {
    const b = v.bkash ?? {}
    const intl = toWhatsAppNumber(b.accountNumber)
    if (!isMobile(intl)) errors['bkash.accountNumber'] = 'Enter an 11-digit bKash number, like 01712345678'
    return {
      method: 'BKASH',
      bkash: {
        accountType:   BKASH_TYPES.includes(b.accountType) ? b.accountType : 'Personal',
        accountName:   text(b.accountName, 120) || null,
        accountNumber: isMobile(intl) ? intl.slice(2) : null,
      },
    }
  }
  if (v?.method === 'BANK') {
    const b = v.bank ?? {}
    const number  = compact(b.accountNumber)
    const routing = compact(b.routingNumber)
    const swift   = compact(b.swiftCode).toUpperCase()
    if (!text(b.bankName, 120)) errors['bank.bankName'] = 'Enter the bank’s name'
    if (!text(b.accountName, 120)) errors['bank.accountName'] = 'Enter the account holder’s name'
    if (!/^[A-Za-z0-9]{6,34}$/.test(number)) errors['bank.accountNumber'] = 'Enter the full account number'
    if (routing && !/^[A-Za-z0-9]{6,11}$/.test(routing)) errors['bank.routingNumber'] = 'A routing number has 9 digits'
    if (swift && !/^[A-Z0-9]{8}([A-Z0-9]{3})?$/.test(swift)) errors['bank.swiftCode'] = 'A SWIFT code has 8 or 11 characters'
    return {
      method: 'BANK',
      bank: {
        bankName: text(b.bankName, 120), accountName: text(b.accountName, 120), accountNumber: number,
        branch: text(b.branch, 120) || null, routingNumber: routing || null, swiftCode: swift || null,
      },
    }
  }
  errors.payout = 'Choose bank transfer or bKash'
  return null
}

const oneOf = (list, message) => (v) => (list.includes(v) ? { value: v } : { error: message })
const required = (max, message) => (v) => { const s = text(v, max); return s ? { value: s } : { error: message } }

const CHECKS = {
  phone:        (v) => { const p = cleanPhone(v); return p ? { value: p } : { error: 'Enter a mobile number, like 01712345678' } },
  contactPhone: (v) => { const p = cleanPhone(v); return p ? { value: p } : { error: 'Enter a phone number, like 01712345678' } },
  address:      (v) => { const s = text(v, 500); return s.length >= 5 ? { value: s } : { error: 'Enter the full address' } },
  agencyName:   required(160, 'Enter the agency’s name'),
  contactName:  required(120, 'Enter the contact person’s name'),
  nationality:  required(60, 'Enter your nationality'),
  skills:       required(300, 'Enter at least one skill'),
  nidNumber:    (v) => { const s = compact(v); return /^(\d{10}|\d{13}|\d{17})$/.test(s) ? { value: s } : { error: 'An NID number has 10, 13 or 17 digits' } },
  passportNumber: (v) => { const s = compact(v).toUpperCase(); return /^[A-Z0-9]{6,12}$/.test(s) ? { value: s } : { error: 'Check the passport number' } },
  tin:          (v) => { const s = compact(v); return TIN_REGEX.test(s) ? { value: s } : { error: 'An e-TIN has 12 digits' } },
  bin:          (v) => { const s = String(v ?? '').replace(/\s+/g, ''); return BIN_REGEX.test(s) ? { value: normalizeBin(s) || s } : { error: 'A BIN has 9 or 13 digits, like 000123456-0101' } },
  gender:       oneOf(GENDERS.map(g => g[0]), 'Choose one'),
  maritalStatus: oneOf(MARITAL.map(m => m[0]), 'Choose one'),
  bloodGroup:   oneOf(BLOOD_GROUPS, 'Choose one'),
  dateOfBirth:  (v) => {
    const s = String(v ?? '')
    const d = /^\d{4}-\d{2}-\d{2}$/.test(s) ? new Date(`${s}T00:00:00.000Z`) : null
    if (!d || Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== s) return { error: 'Choose your date of birth' }
    const age = (Date.now() - d.getTime()) / (365.25 * 86_400_000)
    return age >= 14 && age <= 100 ? { value: s } : { error: 'Check the year' }
  },
  emergencyContacts: (v) => {
    const c = Array.isArray(v) ? v[0] : v
    const contact = { name: text(c?.name, 120), relation: text(c?.relation, 60), phone: cleanPhone(c?.phone) }
    if (!contact.name || !contact.relation) return { error: 'Enter their name and how they are related to you' }
    return contact.phone ? { value: [contact] } : { error: 'Enter their phone number, like 01712345678' }
  },
  photo:     (v) => (typeof v === 'string' && v ? { value: v } : { error: 'Choose a photo' }),
  documents: (v) => {
    const list = (Array.isArray(v) ? v : []).filter(d => d && typeof d.url === 'string').slice(0, MAX_DOCUMENTS)
    return list.length ? { value: list.map(d => ({ url: d.url, type: String(d.type ?? 'OTHER'), name: text(d.name, 200) || null })) } : { error: 'Add a file' }
  },
}

/**
 * Check the fields someone filled in. Only fields of their kind are looked at.
 * @returns {{ clean: object, errors: object }} errors: { [field or 'bank.accountNumber']: message }
 */
export function checkDetails(kind, input = {}) {
  const clean = {}
  const errors = {}
  for (const key of fieldsOf(kind)) {
    if (input?.[key] === undefined) continue
    if (key === 'payout') {
      const p = checkPayout(input.payout, errors)
      if (p) clean.payout = p
      continue
    }
    const { value, error } = CHECKS[key](input[key])
    if (error) errors[key] = error
    else clean[key] = value
  }
  if (clean.documents) {
    const types = docTypesOf(kind).map(t => t[0])
    clean.documents = clean.documents.map(d => ({ ...d, type: types.includes(d.type) ? d.type : 'OTHER' }))
  }
  return { clean, errors }
}

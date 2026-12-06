import mongoose from 'mongoose'
import { nextSequence, counterValue } from '../lib/sequence'
const ProjectSchema = new mongoose.Schema(
  {
    projectCode: { type: String, unique: true, sparse: true },

    // Encrypted content fields
    name:        { type: String, required: true, trim: true },
    description: { type: String, default: null },
    clientId:    { type: mongoose.Schema.Types.ObjectId, ref: 'Client', required: true },

    // Lead venture: the project code prefix and the default for its money.
    venture:     { type: String, required: true },
    // Every venture working on the project, lead first (lib/units.js projectVentureIds;
    // empty on projects saved before a project could have several).
    ventures:    { type: [String], default: undefined },
    category:    { type: String, required: true },
    subcategory: { type: String, default: null },
    projectType: { type: String, enum: ['FIXED', 'MONTHLY'], required: true },

    projectManagerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    teamMembers:      [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],

    status: {
      type:    String,
      enum:    ['PENDING','IN_PROGRESS','IN_REVIEW','REVISION','APPROVED','DELIVERED','ACTIVE','EXPIRING_SOON','RENEWED','ON_HOLD','CANCELLED','FEEDBACK','SUBMITTED'],
      default: 'PENDING',
    },
    priority: { type: String, enum: ['LOW','MEDIUM','HIGH','URGENT'], default: 'MEDIUM' },

    orderDate:  { type: Date, default: Date.now, immutable: true },
    startDate:  { type: Date, default: Date.now },
    deadline:   { type: Date, default: null },

    billingDay:         { type: Number, default: null },
    currentPeriodStart: { type: Date, default: null },
    currentPeriodEnd:   { type: Date, default: null },
    nextBillingDate:    { type: Date, default: null },
    renewalStatus:      { type: String, enum: ['ACTIVE','EXPIRING_SOON','RENEWED','CANCELLED'], default: null },

    // Financial fields — Mixed (legacy Number storage)
    // `budget` IS the project value. There is no separate contract value or
    // discount any more: what is stored here is the net value the client pays.
    budget:           { type: mongoose.Schema.Types.Mixed, default: 0 },
    approvedExpenses: { type: mongoose.Schema.Types.Mixed, default: 0 },
    paidAmount:       { type: mongoose.Schema.Types.Mixed, default: 0 },
    currency:         { type: String, default: 'BDT' },

    brief:          { type: String, default: null },
    briefUpdatedAt: { type: Date, default: null },
    briefUpdatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },

    // Where the client gets the project's files: an encloud shared link made from
    // the project page, or any link staff paste (Google Drive, Dropbox…).
    driveLink:    { type: String, default: null },

    tags:         { type: String, default: null },
    cancelledAt:  { type: Date, default: null },
    cancelReason: { type: String, default: null },
  },
  {
    timestamps: true,
    toJSON: {
      virtuals: true,
      transform(_, ret) { ret.id = ret._id.toString(); delete ret._id; delete ret.__v; return ret },
    },
  }
)

function _toAlpha(n) { let s = ''; n++; while (n > 0) { n--; s = String.fromCharCode(65 + n % 26) + s; n = Math.floor(n / 26) } return s }
function _seqCode(count) { return `${_toAlpha(Math.floor(count / 99))}${String((count % 99) + 1).padStart(2, '0')}` }
// Inverse of _seqCode: 'A01' → 0, 'A99' → 98, 'B01' → 99
function _seqIndex(code) {
  const m = /^([A-Z]+)(\d{2})$/.exec(code ?? '')
  if (!m) return -1
  let alpha = 0
  for (const ch of m[1]) alpha = alpha * 26 + (ch.charCodeAt(0) - 64)
  return (alpha - 1) * 99 + (parseInt(m[2], 10) - 1)
}

// Derive a 3-char prefix from a venture ID as a last-resort fallback
// e.g. "ENSTUDIO" → "ENS", "ENTECH" → "ENT", "CRDESIGN" → "CRD" (letters and digits only)
function _fallbackPrefix(ventureId) {
  return String(ventureId ?? 'PRJ').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 3) || 'PRJ'
}

ProjectSchema.pre('save', async function () {
  if (this.projectCode) return

  // Look up the venture's prefix from the CRM config stored in Settings
  let venturePrefix
  try {
    const setting = await mongoose.model('Setting').findOne({ key: 'crm_config' }).lean()
    if (setting?.value) {
      const cfg     = JSON.parse(setting.value)
      const venture = (cfg.ventures ?? []).find(v => v.id === this.venture)
      if (venture?.prefix) venturePrefix = venture.prefix.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4)
    }
  } catch { /* ignore — fall back below */ }

  if (!venturePrefix) venturePrefix = _fallbackPrefix(this.venture)

  const d    = new Date(this.orderDate ?? Date.now())
  const yymm = `${String(d.getFullYear()).slice(-2)}${String(d.getMonth() + 1).padStart(2, '0')}`
  // ENTP2610A01. Codes issued before 2026-10 read ENTP-2610A01: the floor counts
  // both shapes, and the old counter key (project:ENTP-2610) too.
  const pfx  = `${venturePrefix}P${yymm}`
  const re   = new RegExp(`^${venturePrefix}P-?${yymm}([A-Z]+\\d{2})$`)
  // Allocate from the highest code already used (NOT a count — a count reissues an
  // existing code after any delete and collides on the unique index).
  const existing = await mongoose.model('Project')
    .find({ projectCode: { $regex: re.source } })
    .select('projectCode').lean()
  const maxUsed = existing.reduce((m, d) => Math.max(m, _seqIndex(re.exec(d.projectCode)?.[1]) + 1), 0)
  const floor = Math.max(maxUsed, await counterValue(`project:${venturePrefix}P-${yymm}`))
  const seq = await nextSequence(`project:${pfx}`, floor)
  this.projectCode = `${pfx}${_seqCode(seq - 1)}`
})

/**
 * Keep the project value at or above what the client has actually paid.
 *
 * A project can carry several invoices. When extra ones are raised on top of the
 * original scope and paid, the project really is worth more than it was sold
 * for, so the value grows to match the money received. It never shrinks — an
 * underpaid project keeps the value it was agreed at, so `dueAmount` still
 * shows the shortfall.
 *
 * This lives on the model (not in the payment routes) because every path that
 * credits a payment does so via doc.save(), so the invariant cannot be bypassed.
 */
export function growProjectValueToPaid(doc) {
  const paid  = Number(doc.paidAmount ?? 0)
  const value = Number(doc.budget ?? 0)
  if (!Number.isFinite(paid) || paid <= value + 0.01) return false
  doc.budget = Math.round(paid * 100) / 100
  return true
}

ProjectSchema.pre('save', function () {
  growProjectValueToPaid(this)
})

ProjectSchema.virtual('profit').get(function () {
  return (this.paidAmount ?? 0) - (this.approvedExpenses ?? 0)
})
ProjectSchema.virtual('dueAmount').get(function () {
  return Math.max(0, (this.budget ?? 0) - (this.paidAmount ?? 0))
})
ProjectSchema.virtual('budgetUtilization').get(function () {
  if (!this.budget || this.budget === 0) return 0
  return Math.round((this.approvedExpenses / this.budget) * 100)
})

if (mongoose.models.Project) delete mongoose.models.Project
export default mongoose.model('Project', ProjectSchema)

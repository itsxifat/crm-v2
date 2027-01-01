import mongoose from 'mongoose'
import { nextSequence } from '../lib/sequence'
const SocialLinkSchema = new mongoose.Schema({
  platform: { type: String },
  url:       { type: String },
  label:     { type: String, default: null },
}, { _id: false })

const KycDocSchema = new mongoose.Schema({
  url:        { type: String, required: true },
  name:       { type: String, default: null },
  uploadedAt: { type: Date, default: Date.now },
}, { _id: false })

const ClientSchema = new mongoose.Schema(
  {
    userId:     { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    clientCode: { type: String, unique: true, sparse: true },
    clientType: { type: String, enum: ['INDIVIDUAL', 'COMPANY'], default: 'INDIVIDUAL' },

    // All content fields stored encrypted
    company:       { type: String, default: null },
    companyPhone:  { type: String, default: null },
    companyEmail:  { type: String, default: null },
    contactPerson: { type: String, default: null },
    designation:   { type: String, default: null },
    businessType:  { type: String, default: null },
    industry:      { type: String, default: null },
    priority:      { type: String, enum: ['LOW', 'MEDIUM', 'HIGH', 'VIP'], default: 'MEDIUM' },
    altPhone:      { type: String, default: null },
    timezone:      { type: String, default: null },
    address:       { type: String, default: null },
    city:          { type: String, default: null },
    country:       { type: String, default: null },
    vatNumber:     { type: String, default: null },   // legacy free-text VAT number (kept; prefer `bin`)
    website:       { type: String, default: null },

    // ── Tax identity (Bangladesh) ──
    bin:                 { type: String, default: null },   // VAT Business Identification Number (9 or 13 digits)
    tin:                 { type: String, default: null },   // e-TIN (12 digits)
    vatRegistrationType: { type: String, enum: ['REGISTERED', 'TURNOVER', 'UNREGISTERED', 'FOREIGN', null], default: null },
    isVdsEntity:         { type: Boolean, default: false }, // withholds VAT at source from our invoices
    isTdsEntity:         { type: Boolean, default: false }, // deducts income tax at source from our invoices
    defaultTdsSection:   { type: String, default: null },
    taxNotes:            { type: String, default: null },
    // Mixed — JSON arrays
    socialLinks:   { type: mongoose.Schema.Types.Mixed, default: [] },
    logo:          { type: String, default: null },
    notes:         { type: String, default: null },

    parentClientId: { type: mongoose.Schema.Types.ObjectId, ref: 'Client', default: null },

    // CUSTOMER: the CRM's own sales (projects, quotations, invoices made here).
    // PRODUCT_USER: an account in one of our products (Envo, NCOM) — created by its
    // billing sync, managed under Products → <product> users, never listed as a
    // customer (lib/products/catalog.js). Missing ⇒ CUSTOMER.
    kind: { type: String, enum: ['CUSTOMER', 'PRODUCT_USER'], default: 'CUSTOMER' },

    // Envo customer account this client stands for (lib/products/sync.js). envoOwned:
    // created by the integration, so Envo may keep its name and contacts current;
    // false on a client that existed before and was only linked (never overwritten).
    envoId:    { type: Number, default: undefined },
    envoOwned: { type: Boolean, default: undefined },
    // The same for an NCOM workspace (its number in NCOM).
    ncomId:    { type: Number, default: undefined },
    ncomOwned: { type: Boolean, default: undefined },
    // Products staff say this customer uses (ids of Configuration → Products), beside the
    // linked accounts above and the ones they are invoiced for (lib/support/products.js).
    products:  { type: [String], default: undefined },

    // Company-level portal access switch. false → no member can use this
    // company's portal (checked in lib/clientAccess.js). Independent of User.isActive.
    isActive: { type: Boolean, default: true },

    kyc: {
      status:         { type: String, enum: ['NOT_SUBMITTED', 'PENDING', 'VERIFIED', 'REJECTED'], default: 'NOT_SUBMITTED' },
      documentType:   { type: String, enum: ['NID', 'PASSPORT', 'TRADE_LICENSE', 'OTHERS', null], default: null },
      documentNumber: { type: String, default: null },   // encrypted
      primaryDoc:     { type: String, default: null },   // encrypted
      // Mixed — JSON array
      additionalDocs: { type: mongoose.Schema.Types.Mixed, default: [] },
      remarks:        { type: String, default: null },   // encrypted
      reviewedBy:     { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
      reviewedAt:     { type: Date, default: null },
      submittedAt:    { type: Date, default: null },
    },
  },
  {
    timestamps: true,
    toJSON: {
      virtuals: true,
      transform(_, ret) { ret.id = ret._id.toString(); delete ret._id; delete ret.__v; return ret },
    },
  }
)

ClientSchema.index({ userId: 1 })
ClientSchema.index({ parentClientId: 1 })
ClientSchema.index({ kind: 1 })
ClientSchema.index({ envoId: 1 }, { unique: true, partialFilterExpression: { envoId: { $gt: 0 } } })
ClientSchema.index({ ncomId: 1 }, { unique: true, partialFilterExpression: { ncomId: { $gt: 0 } } })

ClientSchema.pre('save', async function () {
  if (this.clientCode) return
  const now    = new Date()
  const yy     = String(now.getFullYear()).slice(-2)
  const mm     = String(now.getMonth() + 1).padStart(2, '0')
  // ENCL2610A001. Codes issued before 2026-10 read ENCL-2610A001 (clients still
  // log in with them), so the floor and the "taken" check cover both shapes.
  const prefix = `ENCL${yy}${mm}`
  // Global running serial — counts ALL clients ever coded, NOT just this month's,
  // so the number never resets to 001 when the month changes. Skip any serial
  // whose code is already taken (e.g. legacy gaps).
  // nextSequence is atomic, so concurrent creates never get the same serial;
  // the legacy count is only a floor for counters created after existing data.
  const floor = await mongoose.model('Client').countDocuments({ clientCode: { $regex: '^ENCL' } })
  for (let attempt = 0; attempt < 20; attempt++) {
    const seq    = await nextSequence('clientCode', floor)
    const letter = String.fromCharCode(65 + Math.floor((seq - 1) / 999))
    const serial = `${letter}${String(((seq - 1) % 999) + 1).padStart(3, '0')}`
    const code   = `${prefix}${serial}`
    const taken  = await mongoose.model('Client').exists({ clientCode: { $in: [code, `ENCL-${yy}${mm}${serial}`] } })
    if (!taken) { this.clientCode = code; return }
  }
  throw new Error('Could not allocate a unique client code')
})

if (mongoose.models.Client) delete mongoose.models.Client
export default mongoose.model('Client', ClientSchema)

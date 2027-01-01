import mongoose from 'mongoose'
import { nextSequence } from '../lib/sequence'

const id = (ref, extra = {}) => ({ type: mongoose.Schema.Types.ObjectId, ref, ...extra })

// Someone working on the ticket: an employee, freelancer, agency or supplier, by their
// CRM login. Being here lets them read the conversation and reply under their own name.
const PersonSchema = new mongoose.Schema({
  userId:   id('User', { required: true }),
  kind:     { type: String, enum: ['EMPLOYEE', 'FREELANCER', 'AGENCY', 'VENDOR'], required: true },
  name:     { type: String, required: true },      // as we know them (an agency's or supplier's own name)
  addedBy:  id('User', { default: null }),
  addedAt:  { type: Date, default: Date.now },
  mailedAt: { type: Date, default: null },         // last "there is news" email (people outside the company)
}, { _id: false })

/**
 * A support ticket a customer opened from their panel: about one of their projects, one of
 * the products they use, or neither. See docs/support-tickets.md and lib/support/.
 */
const SupportTicketSchema = new mongoose.Schema({
  number:    { type: String, unique: true, sparse: true },       // TKT2701A001
  clientId:  id('Client', { required: true }),
  projectId: id('Project', { default: null }),
  productId: { type: String, default: null },                    // ENVO, NCOM, or any id in Configuration → Products
  openedBy:  id('User', { required: true }),
  subject:   { type: String, required: true, trim: true },
  urgency:   { type: String, enum: ['LOW', 'MEDIUM', 'HIGH', 'URGENT'], default: 'MEDIUM' },
  urgencyRank: { type: Number, default: 1 },                     // 0–3, so lists can sort by urgency
  status:    { type: String, enum: ['OPEN', 'IN_PROGRESS', 'WAITING', 'RESOLVED'], default: 'OPEN' },

  people:    { type: [PersonSchema], default: [] },

  lastMessageAt: { type: Date, default: Date.now },              // what the customer sees
  lastBy:        { type: String, enum: ['CLIENT', 'TEAM'], default: 'CLIENT' },
  lastNoteAt:    { type: Date, default: null },                  // team notes, never the customer's
  firstReplyAt:  { type: Date, default: null },
  resolvedAt:    { type: Date, default: null },
  // When each person last opened the ticket.
  seen:      { type: [new mongoose.Schema({ userId: id('User'), at: Date }, { _id: false })], default: [] },
}, {
  timestamps: true,
  toJSON: { virtuals: true, transform(_, ret) { ret.id = ret._id.toString(); delete ret._id; delete ret.__v; return ret } },
})

SupportTicketSchema.index({ clientId: 1, lastMessageAt: -1 })
SupportTicketSchema.index({ status: 1, urgencyRank: -1, lastMessageAt: 1 })
SupportTicketSchema.index({ 'people.userId': 1 })
SupportTicketSchema.index({ projectId: 1 })
SupportTicketSchema.index({ createdAt: -1 })

SupportTicketSchema.pre('save', async function () {
  this.urgencyRank = ['LOW', 'MEDIUM', 'HIGH', 'URGENT'].indexOf(this.urgency)
  if (this.number) return
  // TKT + year + month + running serial (A001 … A999, B001 …), never reset.
  const now = new Date(Date.now() + 6 * 60 * 60 * 1000)
  const seq = await nextSequence('supportTicket')
  const letter = String.fromCharCode(65 + Math.floor((seq - 1) / 999) % 26)
  this.number = `TKT${String(now.getUTCFullYear()).slice(-2)}${String(now.getUTCMonth() + 1).padStart(2, '0')}${letter}${String(((seq - 1) % 999) + 1).padStart(3, '0')}`
})

if (mongoose.models.SupportTicket) delete mongoose.models.SupportTicket
export default mongoose.model('SupportTicket', SupportTicketSchema)

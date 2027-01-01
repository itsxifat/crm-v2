import mongoose from 'mongoose'

const id = (ref, extra = {}) => ({ type: mongoose.Schema.Types.ObjectId, ref, ...extra })

/** One entry of a ticket's conversation (models/SupportTicket.js). */
const TicketMessageSchema = new mongoose.Schema({
  ticketId: id('SupportTicket', { required: true }),
  // MESSAGE: the customer and the team see it. NOTE: the team only.
  // EVENT: a line about what happened (status, people, work); the team only.
  kind:     { type: String, enum: ['MESSAGE', 'NOTE', 'EVENT'], default: 'MESSAGE' },
  side:     { type: String, enum: ['CLIENT', 'TEAM'], required: true },
  authorId: id('User', { default: null }),
  authorName: { type: String, default: '' },     // kept: the account may be deleted later
  authorKind: { type: String, default: null },   // EMPLOYEE, FREELANCER, AGENCY, VENDOR (team only)
  body:     { type: String, default: '' },
  // Files live in storage/uploads/support under `key`; only lib/support/files.js serves them.
  files: [new mongoose.Schema({
    key:  { type: String, required: true },
    name: { type: String, required: true },
    size: { type: Number, default: 0 },
    type: { type: String, default: 'application/octet-stream' },   // from the file's bytes, not its name
  })],
  // The copy of a reply emailed to the customer.
  email: {
    type: new mongoose.Schema({ state: { type: String, enum: ['SENDING', 'SENT', 'FAILED'] }, to: [String], error: String, at: Date }, { _id: false }),
    default: null,
  },
}, {
  timestamps: { createdAt: true, updatedAt: false },
  toJSON: { virtuals: true, transform(_, ret) { ret.id = ret._id.toString(); delete ret._id; delete ret.__v; return ret } },
})

TicketMessageSchema.index({ ticketId: 1, createdAt: 1 })
TicketMessageSchema.index({ 'files._id': 1 })

if (mongoose.models.TicketMessage) delete mongoose.models.TicketMessage
export default mongoose.model('TicketMessage', TicketMessageSchema)

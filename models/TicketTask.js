import mongoose from 'mongoose'

const id = (ref, extra = {}) => ({ type: mongoose.Schema.Types.ObjectId, ref, ...extra })

/** A piece of work on a support ticket, given to one person on it. */
const TicketTaskSchema = new mongoose.Schema({
  ticketId:  id('SupportTicket', { required: true }),
  userId:    id('User', { required: true }),
  title:     { type: String, required: true, trim: true },
  dueDate:   { type: Date, default: null },
  status:    { type: String, enum: ['TODO', 'IN_PROGRESS', 'DONE'], default: 'TODO' },
  createdBy: id('User', { default: null }),
  doneAt:    { type: Date, default: null },
}, {
  timestamps: true,
  toJSON: { virtuals: true, transform(_, ret) { ret.id = ret._id.toString(); delete ret._id; delete ret.__v; return ret } },
})

TicketTaskSchema.index({ ticketId: 1, createdAt: 1 })
TicketTaskSchema.index({ userId: 1, status: 1, dueDate: 1 })

if (mongoose.models.TicketTask) delete mongoose.models.TicketTask
export default mongoose.model('TicketTask', TicketTaskSchema)

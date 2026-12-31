import mongoose from 'mongoose'

/**
 * One WhatsApp message through Meta's Cloud API (lib/whatsapp/outbox.js): sent by the
 * CRM (direction OUT: a quotation, an invoice, a reminder…) or received from a client
 * (direction IN, from the webhook). Outgoing rows are also the queue of automatic
 * messages: QUEUED rows are sent by the worker, and `dedupeKey` keeps an automatic
 * message (a reminder stage, "paid") from going out twice.
 *
 * Statuses move forward only: QUEUED → SENDING → SENT → DELIVERED → READ, or FAILED.
 * SKIPPED: an automatic message the CRM decided not to send (no number, template not
 * approved…), kept so the reason shows on the invoice.
 */
export const WA_KINDS = [
  'QUOTATION', 'INVOICE', 'PAYMENT_DETAILS', 'DUE_REMINDER', 'OVERDUE_REMINDER', 'SLIP_RECEIVED',
  'PAYMENT_RECEIVED', 'PAYMENT_CONFIRMED', 'PAYMENT_SUCCESS', 'INVOICE_PAID',
  // Accounts: client portal, staff and partners (lib/whatsapp/accounts.js)
  'PORTAL_INVITE', 'PORTAL_ACTIVATED', 'STAFF_ONBOARDING', 'STAFF_ACCOUNT', 'PROFILE_REVIEW', 'PROFILE_APPROVED', 'PARTNER_INVITE',
  // Employees, freelancers and agencies: fill in missing details, or check what is on file (lib/details)
  'DETAILS_REQUEST', 'DETAILS_UPDATE',
  // Envo / NCOM bills: the bill, its reminder, each payment (they pay inside the product)
  'ENVO_BILL', 'ENVO_BILL_REMINDER', 'ENVO_PAYMENT', 'NCOM_BILL', 'NCOM_BILL_REMINDER', 'NCOM_PAYMENT',
  // New Year greeting to customers, leads, employees and freelancers (lib/whatsapp/newYear.js)
  'NEW_YEAR',
  'TEST', 'INBOUND',
]
export const WA_STATUSES = ['QUEUED', 'SENDING', 'SENT', 'DELIVERED', 'READ', 'FAILED', 'SKIPPED', 'RECEIVED']

const WhatsAppMessageSchema = new mongoose.Schema(
  {
    direction: { type: String, enum: ['OUT', 'IN'], default: 'OUT' },
    kind:      { type: String, enum: WA_KINDS, required: true },
    trigger:   { type: String, enum: ['MANUAL', 'AUTO', 'WEBHOOK'], default: 'MANUAL' },

    // International digits, no '+': 8801712345678
    to:     { type: String, default: null },
    from:   { type: String, default: null },
    toName: { type: String, default: null },

    template: {
      name:     { type: String, default: null },
      language: { type: String, default: null },
      params:   { type: [String], default: undefined },  // body {{1}}, {{2}}, …
      button:   { type: String, default: null },          // URL button suffix ({{1}} of the URL)
      payButton: { type: String, default: null },         // second button (Pay Online): the payment link's token
      headerImage: { type: String, default: null },       // picture above the text: Meta's media id
    },
    // The message as the client reads it (template body with the values in), or the text received.
    text: { type: String, default: null },

    invoiceId:   { type: mongoose.Schema.Types.ObjectId, ref: 'Invoice',   default: null },
    quotationId: { type: mongoose.Schema.Types.ObjectId, ref: 'Quotation', default: null },
    clientId:    { type: mongoose.Schema.Types.ObjectId, ref: 'Client',    default: null },
    // Account messages: whose account it is about (a client person, employee, freelancer).
    aboutUserId: { type: mongoose.Schema.Types.ObjectId, ref: 'User',      default: null },

    status:     { type: String, enum: WA_STATUSES, default: 'QUEUED' },
    wamid:      { type: String, default: null },   // Meta's message id
    error:      {
      code:    { type: String, default: null },
      message: { type: String, default: null },
    },
    attempts:      { type: Number, default: 0 },
    nextAttemptAt: { type: Date, default: null },
    scheduledFor:  { type: Date, default: null },   // chosen sending time (greetings); null = at once
    sentAt:        { type: Date, default: null },
    deliveredAt:   { type: Date, default: null },
    readAt:        { type: Date, default: null },
    failedAt:      { type: Date, default: null },

    // Automatic messages only: one per key (reminder:<invoice>:<due day>:<stage>, paid:<invoice>…)
    dedupeKey: { type: String, default: undefined },
    // Inbound: the outgoing message it answers, when WhatsApp says so (or the last one to that number).
    replyTo:   { type: mongoose.Schema.Types.ObjectId, ref: 'WhatsAppMessage', default: null },

    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  },
  {
    timestamps: true,
    toJSON: {
      virtuals: true,
      transform(_, ret) { ret.id = ret._id.toString(); delete ret._id; delete ret.__v; return ret },
    },
  },
)

WhatsAppMessageSchema.index({ dedupeKey: 1 }, { unique: true, partialFilterExpression: { dedupeKey: { $type: 'string' } } })
WhatsAppMessageSchema.index({ wamid: 1 }, { sparse: true })
WhatsAppMessageSchema.index({ status: 1, nextAttemptAt: 1 })
WhatsAppMessageSchema.index({ invoiceId: 1, createdAt: -1 })
WhatsAppMessageSchema.index({ quotationId: 1, createdAt: -1 })
WhatsAppMessageSchema.index({ to: 1, createdAt: -1 })
WhatsAppMessageSchema.index({ createdAt: -1 })

export default mongoose.models.WhatsAppMessage ?? mongoose.model('WhatsAppMessage', WhatsAppMessageSchema)

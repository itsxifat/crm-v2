import mongoose from 'mongoose'

/**
 * One phone call through Envo (lib/telephony/calllog.js).
 *
 * Envo's call records arrive by its webhook or the minute-by-minute sync and carry
 * `envoId` (Asterisk's linkedid), the outcome and the recording. Envo does not say which
 * extension placed or answered a call, so the CRM's phone reports the calls made and
 * taken in it (`userId`). Whichever comes first creates the record; the other joins it
 * (same number, start within a minute or two).
 */
const NoteSchema = new mongoose.Schema(
  {
    text:     { type: String, required: true, maxlength: 2000 },
    userId:   { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    userName: { type: String, default: null },
    at:       { type: Date, default: Date.now },
  },
  { _id: true },
)

const CallLogSchema = new mongoose.Schema(
  {
    envoId:      { type: String, default: null },          // Envo's call id; null until Envo's record is in
    direction:   { type: String, enum: ['inbound', 'outbound', 'internal', 'unknown'], default: 'unknown' },
    from:        { type: String, default: null },          // as Envo reports it
    to:          { type: String, default: null },
    fromName:    { type: String, default: null },
    external:    { type: String, default: null },          // the other party's number
    externalKey: { type: String, default: null },          // lib/telephony/numbers.js numberKey(external)

    startedAt:   { type: Date, required: true },
    answeredAt:  { type: Date, default: null },
    endedAt:     { type: Date, default: null },
    answered:    { type: Boolean, default: false },
    disposition: { type: String, default: null },          // answered · no answer · busy · failed …
    durationSec: { type: Number, default: 0 },
    talkSec:     { type: Number, default: 0 },
    recordingId: { type: Number, default: null },          // Envo /api/v1/recordings/:id

    // Who handled it in the CRM, and from which extension (the phone's report).
    userId:      { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    extension:   { type: String, default: null },

    // The client or lead the number belonged to when the call came in.
    clientId:    { type: mongoose.Schema.Types.ObjectId, ref: 'Client', default: null },
    leadId:      { type: mongoose.Schema.Types.ObjectId, ref: 'Lead', default: null },

    notes:       { type: [NoteSchema], default: [] },
    sources:     { type: [String], default: [] },          // 'envo' (webhook or sync), 'crm' (the phone)
    envoHash:    { type: String, default: null },          // what Envo last said, to skip unchanged rows
  },
  {
    timestamps: true,
    toJSON: {
      virtuals: true,
      transform(_, ret) { ret.id = ret._id.toString(); delete ret._id; delete ret.__v; delete ret.envoHash; return ret },
    },
  },
)

CallLogSchema.index({ envoId: 1 }, { unique: true, partialFilterExpression: { envoId: { $type: 'string' } } })
CallLogSchema.index({ startedAt: -1 })
CallLogSchema.index({ externalKey: 1, startedAt: -1 })
CallLogSchema.index({ clientId: 1, startedAt: -1 })
CallLogSchema.index({ leadId: 1, startedAt: -1 })
CallLogSchema.index({ userId: 1, startedAt: -1 })

export default mongoose.models.CallLog ?? mongoose.model('CallLog', CallLogSchema)

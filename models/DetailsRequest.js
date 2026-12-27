import mongoose from 'mongoose'

/**
 * A link one employee, freelancer or agency opens without signing in to fill in or
 * correct their own details: /my-details/<token> (lib/details/service.js). Sent on
 * WhatsApp (enf_details_request / enf_details_update) or copied by staff.
 *
 * One ACTIVE link per person: sending again makes a new token and the old link stops
 * working. DONE: nothing is missing any more (or they confirmed everything is right).
 */
const DetailsRequestSchema = new mongoose.Schema(
  {
    token:     { type: String, required: true, unique: true, select: false },
    kind:      { type: String, enum: ['EMPLOYEE', 'FREELANCER', 'AGENCY'], required: true },
    refId:     { type: mongoose.Schema.Types.ObjectId, required: true }, // Employee or Freelancer
    userId:    { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    status:    { type: String, enum: ['ACTIVE', 'DONE', 'REPLACED'], default: 'ACTIVE' },
    expiresAt: { type: Date, required: true },
    missing:   { type: [String], default: [] },   // field keys missing when it was made (empty: "check your details")

    messageId: { type: mongoose.Schema.Types.ObjectId, ref: 'WhatsAppMessage', default: null }, // null: link copied by staff
    openedAt:  { type: Date, default: null },
    savedAt:   { type: Date, default: null },
    changed:   { type: [String], default: [] },   // field keys the person filled in or changed (never the values)
    doneAt:    { type: Date, default: null },
    // Files uploaded through this link: only these can be attached when saving.
    uploads:   { type: [String], default: [] },

    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { timestamps: true },
)

DetailsRequestSchema.index({ userId: 1 }, { unique: true, partialFilterExpression: { status: 'ACTIVE' } })
DetailsRequestSchema.index({ userId: 1, createdAt: -1 })

export default mongoose.models.DetailsRequest ?? mongoose.model('DetailsRequest', DetailsRequestSchema)

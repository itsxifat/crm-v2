import mongoose from 'mongoose'

/**
 * A link a client opens without signing in: /doc/<token> shows one invoice or
 * quotation, to read, download as PDF and (an invoice with a balance) pay online.
 * The WhatsApp messages' "View invoice" / "View quotation" buttons open it.
 *
 * One ACTIVE link per document; the token is 24 random bytes and shows that
 * document only.
 */
const DocumentLinkSchema = new mongoose.Schema(
  {
    token:        { type: String, required: true, unique: true, select: false },
    kind:         { type: String, enum: ['INVOICE', 'QUOTATION'], required: true },
    refId:        { type: mongoose.Schema.Types.ObjectId, required: true },
    status:       { type: String, enum: ['ACTIVE', 'REVOKED'], default: 'ACTIVE' },
    views:        { type: Number, default: 0 },
    lastViewedAt: { type: Date, default: null },
    createdBy:    { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    revokedAt:    { type: Date, default: null },
  },
  { timestamps: true },
)

DocumentLinkSchema.index({ kind: 1, refId: 1 }, { unique: true, partialFilterExpression: { status: 'ACTIVE' } })

export default mongoose.models.DocumentLink ?? mongoose.model('DocumentLink', DocumentLinkSchema)

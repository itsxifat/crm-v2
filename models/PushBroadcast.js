import mongoose from 'mongoose'

// A push notification written by a person and sent to many (Notifications → Send).
const PushBroadcastSchema = new mongoose.Schema(
  {
    title:     { type: String, required: true, trim: true, maxlength: 80 },
    message:   { type: String, required: true, trim: true, maxlength: 400 },
    link:      { type: String, default: null, maxlength: 300 },
    audience: {
      type:        { type: String, enum: ['ALL_STAFF', 'ROLES', 'DEPARTMENTS', 'USERS', 'CLIENTS', 'FREELANCERS'], required: true },
      roles:       { type: [String], default: [] },
      departments: { type: [String], default: [] },
      userIds:     [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
    },
    sentById:   { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    sentByName: { type: String, default: null },
    recipients: { type: Number, default: 0 },   // people who got it in the app / CRM
    delivered:  { type: Number, default: 0 },   // phones FCM accepted it for
    failed:     { type: Number, default: 0 },
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
    toJSON: {
      virtuals: true,
      transform(_, ret) { ret.id = ret._id.toString(); delete ret._id; delete ret.__v; return ret },
    },
  }
)

PushBroadcastSchema.index({ createdAt: -1 })

export default mongoose.models.PushBroadcast ?? mongoose.model('PushBroadcast', PushBroadcastSchema)

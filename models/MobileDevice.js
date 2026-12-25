import mongoose from 'mongoose'

// One signed-in copy of the mobile app. Holds the (hashed) refresh token that keeps the
// phone signed in and the FCM token pushes go to. Signing a phone out sets revokedAt,
// which ends its session on the next request (lib/auth.js).
const MobileDeviceSchema = new mongoose.Schema(
  {
    userId:      { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    installId:   { type: String, required: true, maxlength: 64 },   // made by the app on first launch
    name:        { type: String, default: null, maxlength: 80 },    // "Pixel 7"
    platform:    { type: String, enum: ['android', 'ios'], default: 'android' },
    osVersion:   { type: String, default: null, maxlength: 40 },
    appVersion:  { type: String, default: null, maxlength: 40 },

    // sha256 of the refresh tokens (lib/mobile/tokens.js). prevHash stays valid until the
    // current token is used, so a phone that lost the reply to a refresh is not signed out.
    refreshHash: { type: String, default: null },
    prevHash:    { type: String, default: null },
    expiresAt:   { type: Date, required: true },
    signedInAt:  { type: Date, required: true },

    // CLIENT logins: the company this phone is working in.
    activeClientId: { type: mongoose.Schema.Types.ObjectId, ref: 'Client', default: null },

    pushToken:   { type: String, default: null },
    pushTokenAt: { type: Date, default: null },
    lastPushAt:  { type: Date, default: null },

    lastSeenAt:  { type: Date, default: null },
    lastIp:      { type: String, default: null },
    revokedAt:   { type: Date, default: null },
  },
  {
    timestamps: true,
    toJSON: {
      virtuals: true,
      transform(_, ret) {
        ret.id = ret._id.toString()
        delete ret._id; delete ret.__v
        delete ret.refreshHash; delete ret.prevHash; delete ret.pushToken
        return ret
      },
    },
  }
)

MobileDeviceSchema.index({ userId: 1, revokedAt: 1 })
MobileDeviceSchema.index({ userId: 1, installId: 1 }, { unique: true })
// A push token belongs to one signed-in phone at a time.
MobileDeviceSchema.index({ pushToken: 1 }, { partialFilterExpression: { pushToken: { $type: 'string' } } })

export default mongoose.models.MobileDevice ?? mongoose.model('MobileDevice', MobileDeviceSchema)

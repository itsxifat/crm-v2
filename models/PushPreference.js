import mongoose from 'mongoose'

// What one person wants on their phone. No document = everything on, no quiet hours.
const PushPreferenceSchema = new mongoose.Schema(
  {
    userId:       { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
    muted:        { type: [String], default: [] },            // category keys (lib/mobile/categories.js)
    quietEnabled: { type: Boolean, default: false },
    quietFrom:    { type: String, default: '22:00' },         // Asia/Dhaka, HH:MM
    quietTo:      { type: String, default: '08:00' },
    morningBrief: { type: Boolean, default: true },
  },
  { timestamps: true }
)

export default mongoose.models.PushPreference ?? mongoose.model('PushPreference', PushPreferenceSchema)

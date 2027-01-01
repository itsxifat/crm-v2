import mongoose from 'mongoose'

const ref = (model, extra = {}) => ({ type: mongoose.Schema.Types.ObjectId, ref: model, default: null, ...extra })

const FileSchema = new mongoose.Schema({
  key:  { type: String, required: true },          // storage/uploads/task-files/<key>, see lib/tasks/files.js
  name: { type: String, required: true },
  size: { type: Number, required: true },
  type: { type: String, required: true },
})

// What the giver said about one hand-in.
const ReviewSchema = new mongoose.Schema({
  by:       ref('User'),
  name:     { type: String, default: null },
  at:       { type: Date, required: true },
  decision: { type: String, enum: ['APPROVE', 'RETURN'], required: true },
  rating:   { type: Number, min: 1, max: 5, default: null },
  note:     { type: String, default: null },
}, { _id: false })

// Each time the work is handed in. `dueAt` is the deadline that was in force at that moment.
const SubmissionSchema = new mongoose.Schema({
  by:     ref('User'),
  name:   { type: String, default: null },
  at:     { type: Date, required: true },
  note:   { type: String, default: null },
  links:  { type: [String], default: [] },
  files:  { type: [FileSchema], default: [] },
  dueAt:  { type: Date, default: null },
  review: { type: ReviewSchema, default: null },
})

/**
 * A task given to one employee. Who may do what: lib/tasks/access.js. Every change goes
 * through lib/tasks/service.js. See docs/tasks.md.
 */
const TaskSchema = new mongoose.Schema(
  {
    projectId:            ref('Project'),                              // null: work that belongs to no project
    title:                { type: String, required: true, trim: true },
    description:          { type: String, default: null },
    status: {
      type:    String,
      enum:    ['TODO', 'IN_PROGRESS', 'IN_REVIEW', 'COMPLETED', 'CANCELLED'],
      default: 'TODO',
    },
    priority: {
      type:    String,
      enum:    ['LOW', 'MEDIUM', 'HIGH', 'URGENT'],
      default: 'MEDIUM',
    },
    // A day without a time lasts until the end of that day in Dhaka (lib/tasks/deadline.js).
    dueDate:              { type: Date, default: null },
    dueHasTime:           { type: Boolean, default: false },
    estimatedHours:       { type: mongoose.Schema.Types.Mixed, default: null },
    actualHours:          { type: mongoose.Schema.Types.Mixed, default: null },
    // Tasks are assigned to in-house employees only. Freelancers/agencies are
    // engaged at the project level (FreelancerAssignment), not via tasks.
    assignedEmployeeId:   ref('Employee'),
    assignedFreelancerId: ref('Freelancer'), // deprecated
    assignmentStatus:     { type: String, enum: ['ASSIGNED', 'ACCEPTED', 'DECLINED'], default: 'ASSIGNED' },
    acceptedAt:           { type: Date, default: null },
    givenAt:              { type: Date, default: null },   // to whoever has it now; older tasks: createdAt
    declinedAt:           { type: Date, default: null },
    isClientVisible:      { type: Boolean, default: false },
    // Free-text, comma-separated tags (entered in the task modal).
    tags:                 { type: String,  default: null },
    position:             { type: Number,  default: 0 },
    // Set when the task moves into COMPLETED (cleared when it leaves it) — used
    // for "completed this month" metrics; updatedAt changes on any edit.
    completedAt:          { type: Date,    default: null },

    // Who gave it and who checks it. null on tasks from before 2027.
    createdBy:     ref('User'),
    reviewerId:    ref('User'),
    groupId:       { type: mongoose.Schema.Types.ObjectId, default: null },   // given to several people at once: one task each
    declineReason: { type: String, default: null },
    checklist:     { type: [new mongoose.Schema({ text: { type: String, required: true }, doneAt: { type: Date, default: null } })], default: [] },
    files:         { type: [FileSchema], default: [] },                       // from the giver
    submissions:   { type: [SubmissionSchema], default: [] },
    rating:        { type: Number, min: 1, max: 5, default: null },           // of the approved work
    // The assignee asked for a later deadline.
    timeRequest: {
      type: new mongoose.Schema({
        at: Date, reason: String, dueDate: Date, dueHasTime: Boolean,
        state: { type: String, enum: ['OPEN', 'GIVEN', 'REFUSED'], default: 'OPEN' },
        answeredAt: { type: Date, default: null }, note: { type: String, default: null },
      }, { _id: false }),
      default: null,
    },
    // How much of the project the assignee sees (lib/tasks/share.js). Missing on older tasks.
    share: {
      type: new mongoose.Schema({ level: { type: String, enum: ['TASK', 'CHOSEN', 'FULL'], required: true }, fields: { type: [String], default: [] } }, { _id: false }),
      default: undefined,
    },
    log: { type: [new mongoose.Schema({ by: ref('User'), name: String, text: String, at: Date }, { _id: false })], default: [] },
    // The deadline each reminder went out for, so a moved deadline is reminded again.
    reminded: { soonFor: { type: Date, default: null }, lateFor: { type: Date, default: null } },
  },
  {
    timestamps: true,
    // Two people acting on a task at once: the second save fails instead of undoing the first.
    optimisticConcurrency: true,
    toJSON: {
      virtuals: true,
      // Only lib/tasks/serialize.js hands these out, after checking who is asking.
      transform(_, ret) {
        ret.id = ret._id.toString()
        for (const k of ['_id', '__v', 'submissions', 'rating', 'timeRequest', 'share', 'log', 'reminded', 'files', 'declineReason', 'checklist', 'groupId', 'givenAt']) delete ret[k]
        return ret
      },
    },
  }
)

TaskSchema.index({ assignedEmployeeId: 1, status: 1, dueDate: 1 })
TaskSchema.index({ projectId: 1, status: 1 })
TaskSchema.index({ createdBy: 1, status: 1 })
TaskSchema.index({ reviewerId: 1, status: 1 })
TaskSchema.index({ status: 1, dueDate: 1 })
TaskSchema.index({ 'files._id': 1 }, { sparse: true })
TaskSchema.index({ 'submissions.files._id': 1 }, { sparse: true })

// Keep completedAt in sync with status transitions.
TaskSchema.pre('save', function (next) {
  if (this.isModified('status')) {
    this.completedAt = this.status === 'COMPLETED' ? (this.completedAt ?? new Date()) : null
  }
  next()
})

TaskSchema.pre(['findOneAndUpdate', 'updateOne'], async function () {
  const update = this.getUpdate() ?? {}
  const status = update.$set?.status ?? update.status
  if (status === undefined) return
  if (status !== 'COMPLETED') {
    this.set('completedAt', null)
    return
  }
  // Only stamp on the transition INTO COMPLETED (reorders/edits within the column keep it)
  const current = await this.model.findOne(this.getQuery()).select('status').lean()
  if (current?.status === 'COMPLETED') return
  this.set('completedAt', new Date())
})

if (mongoose.models.Task) delete mongoose.models.Task
export default mongoose.model('Task', TaskSchema)

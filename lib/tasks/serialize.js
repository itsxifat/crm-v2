/** lib/tasks/serialize.js — SERVER-ONLY: what a task looks like to whoever asks. */
import { Comment, Employee, Leave, Task, Timesheet, User } from '@/models'
import { DEFAULT_SHARE, SHARE_LOG, isOpen } from './constants'
import { daysLate, deadlineOf, dueParts, leaveDays } from './deadline'
import { beforeStart, scoreOf, taskFacts } from './score'
import { rightsOn } from './access'
import { projectOnTask } from './share'
import { getRules } from './weights'

const str = (v) => String(v?._id ?? v ?? '')
const files = (list) => (list ?? []).map(f => ({ id: str(f._id), name: f.name, size: f.size, type: f.type }))

/** Employees → { employeeId, userId, name, avatar, sub } by employee id. */
export async function peopleMap(employeeIds) {
  const ids = [...new Set(employeeIds.filter(Boolean).map(str))]
  const rows = ids.length ? await Employee.find({ _id: { $in: ids } }).select('userId designation position department').populate({ path: 'userId', select: 'name avatar' }).lean() : []
  return new Map(rows.map(e => [str(e._id), { employeeId: str(e._id), userId: str(e.userId), name: e.userId?.name ?? 'Former employee', avatar: e.userId?.avatar ?? null, sub: e.designation || e.position || e.department || null }]))
}
export async function userNames(ids) {
  const list = [...new Set(ids.filter(Boolean).map(str))]
  return new Map((list.length ? await User.find({ _id: { $in: list } }).select('name avatar').lean() : []).map(u => [str(u._id), { id: str(u._id), name: u.name, avatar: u.avatar ?? null }]))
}

/** One task with everything its page shows. */
export async function taskView(me, doc) {
  const t = doc.toObject ? doc.toObject() : doc
  const rights = rightsOn(me, t)
  const manager = rights.manage || rights.review
  const reviewerId = t.reviewerId ?? t.createdBy
  const [people, users, project, comments, hours, siblings, leaves, rules] = await Promise.all([
    peopleMap([t.assignedEmployeeId]), userNames([t.createdBy, reviewerId]), projectOnTask(me.session, t, rights),
    Comment.find({ taskId: t._id }).sort({ createdAt: 1 }).populate({ path: 'authorId', select: 'name avatar' }).lean(),
    Timesheet.find({ taskId: t._id }).sort({ date: -1, createdAt: -1 }).lean(),
    t.groupId && manager ? Task.find({ groupId: t.groupId, _id: { $ne: t._id } }).select('assignedEmployeeId createdBy reviewerId projectId status rating dueDate dueHasTime assignmentStatus').lean() : [],
    t.assignedEmployeeId ? Leave.find({ employeeId: t.assignedEmployeeId, status: 'APPROVED', endDate: { $gte: new Date(new Date(t.createdAt).getTime() - 86_400_000) } }).select('startDate endDate').lean() : [],
    getRules(),
  ])
  const visible = siblings.filter(s => rightsOn(me, s))
  const others = visible.length ? await peopleMap(visible.map(s => s.assignedEmployeeId)) : new Map()
  const person = people.get(str(t.assignedEmployeeId)) ?? null
  const leave = leaveDays(leaves), now = new Date(), due = deadlineOf(t)
  const facts = person ? taskFacts(t, { userId: person.userId, leave, start: rules.start, now }) : null
  const score = facts ? scoreOf(facts, rules.weights) : null
  const who = (id, name) => ({ name: name ?? 'Someone', avatar: users.get(str(id))?.avatar ?? (person && str(id) === person.userId ? person.avatar : null), me: str(id) === me.uid })
  const own = rights.self
  return {
    id: str(t._id), title: t.title, description: t.description ?? null, status: t.status, priority: t.priority,
    due: due?.toISOString() ?? null, dueHasTime: !!t.dueHasTime, dueParts: dueParts(t),
    lateDays: isOpen(t) ? daysLate(now, due, leave) : 0, late: isOpen(t) && !!due && due < now,
    estimatedHours: Number(t.estimatedHours) || null, hours: Math.round(hours.reduce((n, h) => n + h.hours, 0) * 100) / 100,
    checklist: (t.checklist ?? []).map(c => ({ id: str(c._id), text: c.text, done: !!c.doneAt })), files: files(t.files),
    person: person && { ...person, me: person.userId === me.uid }, giver: t.createdBy ? users.get(str(t.createdBy)) ?? { id: str(t.createdBy), name: 'Former colleague' } : null,
    reviewer: reviewerId ? users.get(str(reviewerId)) ?? { id: str(reviewerId), name: 'Former colleague' } : null,
    assignment: t.assignmentStatus, declineReason: t.declineReason ?? null, createdAt: t.createdAt, completedAt: t.completedAt ?? null,
    isClientVisible: !!t.isClientVisible,
    submissions: (t.submissions ?? []).map(s => ({
      id: str(s._id), at: s.at, by: who(s.by, s.name), note: s.note ?? null, links: s.links ?? [], files: files(s.files),
      dueAt: s.dueAt ?? null, lateDays: daysLate(s.at, s.dueAt, leave),
      review: s.review ? { by: who(s.review.by, s.review.name), at: s.review.at, decision: s.review.decision, rating: s.review.rating ?? null, note: s.review.note ?? null } : null,
    })),
    scoredFrom: beforeStart(t, rules.start) ? rules.from : null,      // set when it was given before scoring began
    rating: t.rating ?? null, score: score && !score.open ? { score: score.score, parts: score.parts, lateDays: score.lateDays } : null,
    timeRequest: t.timeRequest ? { at: t.timeRequest.at, reason: t.timeRequest.reason, due: t.timeRequest.dueDate, dueHasTime: !!t.timeRequest.dueHasTime, parts: dueParts({ dueDate: t.timeRequest.dueDate, dueHasTime: t.timeRequest.dueHasTime }), state: t.timeRequest.state, note: t.timeRequest.note ?? null } : null,
    project, share: rights.manage && !own && t.projectId ? (t.share?.level ? { level: t.share.level, fields: t.share.fields ?? [] } : { level: 'FULL', fields: DEFAULT_SHARE.fields }) : null,
    projectId: rights.manage && project && !project.hidden ? str(t.projectId) : null,
    comments: comments.map(c => ({ id: str(c._id), content: c.content, at: c.createdAt, name: c.authorId?.name ?? 'Former colleague', avatar: c.authorId?.avatar ?? null, mine: str(c.authorId) === me.uid })),
    timesheets: hours.map(h => ({ id: str(h._id), hours: h.hours, description: h.description ?? null, date: h.date })),
    others: visible.map(s => ({ id: str(s._id), person: others.get(str(s.assignedEmployeeId)) ?? null, status: s.status, rating: s.rating ?? null, declined: s.assignmentStatus === 'DECLINED', late: isOpen(s) && !!s.dueDate && deadlineOf(s) < now })),
    log: (t.log ?? []).filter(l => manager || l.text !== SHARE_LOG).map(l => ({ name: l.name, text: l.text, at: l.at, mine: str(l.by) === me.uid })),
    can: { manage: rights.manage, review: rights.review, remove: rights.remove, work: rights.assignee, self: own, give: me.canGive, performance: rights.assignee || me.canSeePerformance },
  }
}

/** The shape the phone app and the older project screens read. */
const ASSIGNEE = [
  { path: 'assignedEmployeeId',   select: 'userId designation', populate: { path: 'userId', select: 'id name avatar' } },
  { path: 'assignedFreelancerId', select: 'userId designation', populate: { path: 'userId', select: 'id name avatar' } },
]
export async function legacyTask(doc, project, counts = {}) {
  await doc.populate(ASSIGNEE)
  return { ...doc.toJSON(), projectId: project ? { id: project.id, name: project.name } : null, _count: { comments: 0, attachments: 0, ...counts } }
}
export const legacyPopulate = ASSIGNEE

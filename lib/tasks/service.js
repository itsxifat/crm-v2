/**
 * lib/tasks/service.js — SERVER-ONLY: everything that happens to a task.
 * The API routes check who is asking (access.js), then call these. The older routes the
 * phone app uses (/api/tasks, /api/projects/:id/tasks) end up here as well.
 */
import mongoose from 'mongoose'
import { Attachment, Comment, Employee, Project, Task, Timesheet, User } from '@/models'
import { createNotification } from '@/lib/createNotification'
import { staffWith } from '@/lib/mobile/audience'
import { isValidObjectId } from '@/lib/objectId'
import { canAccessProject, canViewProjectFinancials } from '@/lib/projectAccess'
import { dhakaParts } from '@/lib/dhakaTime'
import { LIMITS, PRIORITIES, SHARE_LOG, STATUSES, isOpen } from './constants'
import { deadlineOf, endOfDay, parseDue } from './deadline'
import { TaskError } from './access'
import { cleanShare } from './share'
import { drop, store } from './files'

const str  = (v) => String(v?._id ?? v ?? '')
const clip = (s, n = 140) => { const t = str(s).replace(/\s+/g, ' ').trim(); return t.length > n ? `${t.slice(0, n - 1)}…` : t }
const quietly = (label, job) => { Promise.resolve().then(job).catch(err => console.error(`[tasks] ${label}`, err?.message || err)) }
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/** "7 Jan" or "7 Jan, 15:30" */
export function dueText(t) {
  if (!t?.dueDate) return 'no deadline'
  const p = dhakaParts(t.dueDate), d = new Date(new Date(t.dueDate).getTime() + 6 * 3_600_000)
  return `${p.day} ${MONTHS[p.month]}${t.dueHasTime ? `, ${d.toISOString().slice(11, 16)}` : ''}`
}

// ── Reading what was sent ────────────────────────────────────────────────────

function textOf(value, { max, what, field, required = false }) {
  const t = str(value).replace(/\r\n/g, '\n').replace(/\u0000/g, '').trim()
  if (required && !t) throw new TaskError(`${what} is empty`, 422, field)
  if (t.length > max) throw new TaskError(`${what} is too long (up to ${max.toLocaleString('en')} characters)`, 422, field)
  return t || null
}
function dueOf(value) {
  const due = parseDue(value)
  if (!due) throw new TaskError('That deadline is not a date', 422, 'due')
  return due
}
function hoursOf(value) {
  if (value === null || value === undefined || value === '') return null
  const n = Number(value)
  if (!Number.isFinite(n) || n <= 0 || n > LIMITS.hours) throw new TaskError('Hours must be a number above 0', 422, 'estimatedHours')
  return Math.round(n * 100) / 100
}
function linksOf(value) {
  const list = (Array.isArray(value) ? value : []).map(v => str(v).trim()).filter(Boolean)
  if (list.length > LIMITS.links) throw new TaskError(`Up to ${LIMITS.links} links`, 422, 'links')
  return list.map(l => {
    const url = /^[a-z][a-z0-9+.-]*:/i.test(l) ? l : `https://${l}`
    let ok = false
    try { ok = /^https?:$/.test(new URL(url).protocol) && l.length <= LIMITS.link && /\./.test(new URL(url).hostname) } catch { /* not a link */ }
    if (!ok) throw new TaskError(`"${clip(l, 60)}" is not a link`, 422, 'links')
    return url
  })
}
/** Steps as typed; those that were there keep their id and their tick. */
function checklistOf(value, current = []) {
  const list = (Array.isArray(value) ? value : []).map(v => (typeof v === 'string' ? { text: v } : v ?? {})).filter(v => str(v.text).trim())
  if (list.length > LIMITS.checklist) throw new TaskError(`Up to ${LIMITS.checklist} steps`, 422, 'checklist')
  const old = new Map(current.map(c => [str(c._id), c]))
  return list.map(v => {
    const text = textOf(v.text, { max: LIMITS.checkText, what: 'A step', field: 'checklist' }), was = old.get(str(v.id))
    return was ? { _id: was._id, text, doneAt: was.doneAt } : { text, doneAt: null }
  })
}

/** An employee who can be given work, with their login. */
async function personOf(employeeId, { giving = true } = {}) {
  const emp = isValidObjectId(employeeId) ? await Employee.findById(employeeId).select('userId resigned').populate({ path: 'userId', select: 'name isActive' }).lean() : null
  if (!emp?.userId) throw new TaskError('That employee was not found', 422, 'people')
  if (giving && (emp.resigned || emp.userId.isActive === false)) throw new TaskError(`${emp.userId.name} no longer works here`, 422, 'people')
  return { employeeId: str(emp._id), userId: str(emp.userId._id), name: emp.userId.name }
}
/** Login of a task's assignee, or null. */
export async function assigneeUser(task) {
  if (!task.assignedEmployeeId) return null
  const emp = await Employee.findById(task.assignedEmployeeId).select('userId').lean()
  return emp?.userId ? str(emp.userId) : null
}

async function reviewerOf(value, me) {
  if (!value || str(value) === me.uid) return me.uid
  const user = isValidObjectId(value) ? await User.findOne({ _id: value, isActive: true, role: { $in: ['SUPER_ADMIN', 'MANAGER', 'EMPLOYEE'] } }).select('name').lean() : null
  if (!user) throw new TaskError('The person who should check it was not found', 422, 'reviewerId')
  if (!(await staffWith('tasks.view')).includes(str(value))) throw new TaskError(`${user.name} doesn't have access to tasks`, 422, 'reviewerId')
  return str(value)
}

// ── Telling people ───────────────────────────────────────────────────────────

// Kept in this form: the phone app opens tasks from it, and the page moves on to /admin/tasks/<id>.
export const taskLink = (task) => `/admin/tasks?task=${str(task)}`

/** Never names the project: the person may not be told which one it is. */
function tell(me, userIds, { title, message, task, type = 'TASK' }) {
  const to = [...new Set(userIds.filter(Boolean).map(str))].filter(id => id !== me.uid)
  if (to.length) quietly(title, () => createNotification({ userId: to, title, message, type, link: taskLink(task) }))
}
/** Who hears that there is something to check. Older tasks have no giver: then the project's manager, or the Super Admins. */
export async function checkersOf(task) {
  if (task.reviewerId ?? task.createdBy) return [task.reviewerId ?? task.createdBy]
  const lead = task.projectId ? (await Project.findById(task.projectId).select('projectManagerId').lean())?.projectManagerId : null
  return lead ? [lead] : User.find({ role: 'SUPER_ADMIN', isActive: true }).distinct('_id')
}
const tellCheckers = (me, task, what) => quietly('checkers', async () => tell(me, await checkersOf(task), { ...what, task }))

const log = (task, me, text) => {
  task.log.push({ by: me.uid, name: me.name, text, at: new Date() })
  if (task.log.length > LIMITS.log) task.log.splice(0, task.log.length - LIMITS.log)
}
async function save(task) {
  try { await task.save() } catch (err) {
    if (err?.name === 'VersionError') throw new TaskError('Someone changed this task at the same moment. Look at it again and repeat what you did', 409)
    throw err
  }
  return task
}

// ── Giving work ──────────────────────────────────────────────────────────────

async function projectFor(me, id, { forOthers }) {
  if (!id) return null
  const project = isValidObjectId(id) ? await Project.findById(id).select('projectManagerId teamMembers').lean() : null
  if (!project) throw new TaskError('That project was not found', 404, 'projectId')
  // A project someone only sees through a task of theirs is not theirs to pass on.
  if (!(await canAccessProject(me.session, project, { tasks: !forOthers }))) throw new TaskError('You can\'t give tasks on that project', 403, 'projectId')
  return project
}

/**
 * Create a task, one for each person picked. `people` are employee ids; without the right
 * to assign it is the creator's own. Returns the created tasks.
 */
export async function createTasks({ me, body, files = [] }) {
  if (!me.canCreate) throw new TaskError('You can\'t create tasks', 403)
  const ids = [...new Set((Array.isArray(body.people) ? body.people : []).map(str).filter(Boolean))]
  if (ids.length > LIMITS.people) throw new TaskError(`Up to ${LIMITS.people} people at a time`, 422, 'people')
  if (!ids.length && !me.canGive) {
    if (!me.employeeId) throw new TaskError('You can\'t give tasks to others', 403, 'people')
    ids.push(me.employeeId)
  }
  const others = ids.filter(i => i !== me.employeeId)
  if (others.length && !me.canGive) throw new TaskError('You can\'t give tasks to others', 403, 'people')
  const people = await Promise.all(ids.map(i => personOf(i)))
  if (others.length) {
    const reach = new Set(await staffWith('tasks.view')), without = people.filter(p => !reach.has(p.userId))
    if (without.length) throw new TaskError(`${without.map(p => p.name).join(', ')} can't open Tasks. Give them the right to view tasks first`, 422, 'people')
  }

  const base = {
    title: textOf(body.title, { max: LIMITS.title, what: 'The title', field: 'title', required: true }),
    description: textOf(body.description, { max: LIMITS.description, what: 'The description', field: 'description' }),
    priority: PRIORITIES.includes(body.priority) ? body.priority : 'MEDIUM',
    estimatedHours: hoursOf(body.estimatedHours), checklist: checklistOf(body.checklist),
    isClientVisible: !!body.isClientVisible && !!body.projectId, createdBy: me.uid, ...dueOf(body.due),
  }
  if (base.dueDate && deadlineOf(base) < new Date() && !body.allowPast) throw new TaskError('That deadline has already passed', 422, 'due')
  const project = await projectFor(me, body.projectId, { forOthers: others.length > 0 || !ids.length })
  base.projectId = project?._id ?? null
  // Without a project there is nothing to hide, but the choice is stored: a missing one means an older task.
  const share = cleanShare(body.share, { money: canViewProjectFinancials(me.session) })
  const reviewerId = await reviewerOf(body.reviewerId, me)
  if (people.some(p => p.userId === reviewerId && reviewerId !== me.uid)) throw new TaskError('Nobody can check their own work. Pick someone else to check it', 422, 'reviewerId')

  const stored = files.length ? await store(files) : []
  const groupId = people.length > 1 ? new mongoose.Types.ObjectId() : null
  const now = new Date()
  const first = { by: me.uid, name: me.name, text: people.length > 1 ? `gave this task to ${people.length} people` : 'created the task', at: now }
  const position = ((await Task.findOne({ projectId: base.projectId, status: 'TODO' }).sort({ position: -1 }).select('position').lean())?.position ?? 0) + 1
  const own = (p) => p?.userId === me.uid
  let tasks
  try {
    tasks = await Task.create((people.length ? people : [null]).map(p => ({
      ...base, groupId, position, givenAt: p ? now : null, files: stored, log: [first], reviewerId: own(p) ? me.uid : reviewerId,
      share: own(p) ? cleanShare(null, {}) : share,
      assignedEmployeeId: p?.employeeId ?? null, ...(own(p) ? { assignmentStatus: 'ACCEPTED', acceptedAt: now } : {}),
    })))
  } catch (err) { await drop(stored); throw err }
  tasks.forEach((t, i) => { if (people[i]) tell(me, [people[i].userId], { title: `New task from ${me.name}`, message: `${clip(t.title, 100)}${t.dueDate ? `. Due ${dueText(t)}` : ''}`, task: t }) })
  return tasks
}

// ── Changing it ──────────────────────────────────────────────────────────────

function setDue(task, due) {
  task.dueDate = due.dueDate; task.dueHasTime = due.dueHasTime
}
const sameDue = (task, due) => (task.dueDate ? deadlineOf(task).getTime() : null) === (due.dueDate ? due.dueDate.getTime() : null) && !!task.dueHasTime === due.dueHasTime

/** Edit the task itself. Only the fields that were sent change. */
export async function editTask({ me, task, rights, body, files = [] }) {
  if (!rights.manage) throw new TaskError('Only whoever gave the task can change it', 403)
  const has = (k) => body[k] !== undefined, news = []
  if (has('title')) task.title = textOf(body.title, { max: LIMITS.title, what: 'The title', field: 'title', required: true })
  if (has('description')) task.description = textOf(body.description, { max: LIMITS.description, what: 'The description', field: 'description' })
  if (has('priority') && PRIORITIES.includes(body.priority) && body.priority !== task.priority) { task.priority = body.priority; log(task, me, `set the priority to ${body.priority.toLowerCase()}`) }
  if (has('estimatedHours')) task.estimatedHours = hoursOf(body.estimatedHours)
  if (has('checklist')) task.checklist = checklistOf(body.checklist, task.checklist)
  if (has('isClientVisible')) task.isClientVisible = !!body.isClientVisible && !!task.projectId
  if (has('due')) {
    const due = dueOf(body.due)
    if (!sameDue(task, due)) {
      if (due.dueDate && due.dueDate < new Date() && isOpen(task) && !body.allowPast) throw new TaskError('That deadline has already passed', 422, 'due')
      setDue(task, due)
      if (task.timeRequest?.state === 'OPEN') Object.assign(task.timeRequest, { state: 'GIVEN', answeredAt: new Date() })
      log(task, me, due.dueDate ? `moved the deadline to ${dueText(task)}` : 'removed the deadline')
      news.push(due.dueDate ? `New deadline: ${dueText(task)}` : 'The deadline was removed')
    }
  }
  if (has('share') && task.projectId && !rights.self) {
    const share = cleanShare(body.share, { money: canViewProjectFinancials(me.session), current: task.share })
    const was = task.share ?? { level: 'FULL', fields: [] }
    if (share.level !== was.level || share.fields.join() !== [...(was.fields ?? [])].join()) {
      // Opening more of the project takes access of one's own, like giving a task on it.
      await projectFor(me, task.projectId, { forOthers: true })
      task.share = share
      log(task, me, SHARE_LOG)
    }
  }
  if (has('reviewerId') && str(body.reviewerId || me.uid) !== str(task.reviewerId ?? task.createdBy)) {
    const reviewer = await reviewerOf(body.reviewerId, me)
    if (reviewer === await assigneeUser(task) && !rights.self) throw new TaskError('Nobody can check their own work. Pick someone else to check it', 422, 'reviewerId')
    task.reviewerId = reviewer
    const name = reviewer === me.uid ? me.name : (await User.findById(reviewer).select('name').lean())?.name
    log(task, me, `made ${name} the one who checks it`)
    if (task.status === 'IN_REVIEW') tell(me, [reviewer], { title: 'Work to check', message: clip(task.title), task })
  }
  const removed = []
  if (Array.isArray(body.removeFiles)) for (const id of body.removeFiles) {
    const f = task.files.id(str(id))
    if (f) { removed.push({ key: f.key }); task.files.pull(f._id) }
  }
  let given = null
  if (has('assignedEmployeeId') && str(body.assignedEmployeeId) !== str(task.assignedEmployeeId)) given = await reassign({ me, task, employeeId: body.assignedEmployeeId })
  const stored = files.length ? await store(files) : []
  task.files.push(...stored)
  try { await save(task) } catch (err) { await drop(stored); throw err }
  await drop(removed)

  if (given) tell(me, [given.userId], { title: `New task from ${me.name}`, message: `${clip(task.title, 100)}${task.dueDate ? `. Due ${dueText(task)}` : ''}`, task })
  else if (news.length && isOpen(task)) { const to = await assigneeUser(task); if (to) tell(me, [to], { title: clip(task.title, 60), message: news.join('. '), task }) }
  return task
}

/** Hand the task to someone else, or to nobody. It starts again for them. */
async function reassign({ me, task, employeeId }) {
  if (!me.canGive) throw new TaskError('You can\'t give tasks to others', 403, 'people')
  if (task.status === 'COMPLETED') throw new TaskError('This task is finished. Open it again first', 422, 'people')
  const was = await assigneeUser(task)
  const person = employeeId ? await personOf(employeeId) : null
  if (person && person.userId !== me.uid && !(await staffWith('tasks.view')).includes(person.userId)) throw new TaskError(`${person.name} can't open Tasks. Give them the right to view tasks first`, 422, 'people')
  if (person && person.userId === str(task.reviewerId ?? task.createdBy) && str(task.createdBy) !== person.userId) throw new TaskError(`${person.name} is the one who checks this task. Pick someone else to check it first`, 422, 'people')
  if (task.projectId && person && person.userId !== me.uid) await projectFor(me, task.projectId, { forOthers: true })
  if (person && person.userId === str(task.createdBy) && person.userId !== me.uid) task.createdBy = me.uid   // now it is work given to them
  if (person && str(task.reviewerId ?? '') === person.userId) task.reviewerId = me.uid
  task.assignedEmployeeId = person?.employeeId ?? null
  task.givenAt = person ? new Date() : null
  Object.assign(task, { assignmentStatus: 'ASSIGNED', acceptedAt: null, declinedAt: null, declineReason: null, timeRequest: null })
  if (task.status !== 'CANCELLED') task.status = 'TODO'
  log(task, me, person ? `gave it to ${person.name}` : 'took it back from whoever had it')
  if (was && was !== person?.userId) tell(me, [was], { title: 'A task is no longer yours', message: clip(task.title), task })
  return person && person.userId !== me.uid ? person : null
}

export async function deleteTask({ task, rights }) {
  if (!rights.remove) throw new TaskError('You can\'t delete this task', 403)
  await Task.deleteOne({ _id: task._id })
  await Promise.all([Comment.deleteMany({ taskId: task._id }), Timesheet.deleteMany({ taskId: task._id }), Attachment.deleteMany({ taskId: task._id })])
  await drop([...task.files, ...task.submissions.flatMap(s => s.files)].map(f => ({ key: f.key })))
}

// ── Doing it ─────────────────────────────────────────────────────────────────

const needOpen = (task) => {
  if (task.status === 'IN_REVIEW') throw new TaskError('It is handed in and waits for the check')
  if (!isOpen(task)) throw new TaskError(task.status === 'COMPLETED' ? 'This task is finished' : 'This task was cancelled')
}
const begin = (task) => {
  if (task.assignmentStatus !== 'ACCEPTED') { task.assignmentStatus = 'ACCEPTED'; task.acceptedAt = new Date(); task.declinedAt = null; task.declineReason = null }
}

/** Every button on a task. `body.action` says which. */
export async function act({ me, task, rights, body, files = [] }) {
  const run = Object.hasOwn(ACTIONS, str(body.action)) ? ACTIONS[body.action] : null
  if (!run) throw new TaskError('Unknown action')
  const stored = []
  try {
    const after = await run({ me, task, rights, body, keep: async () => { stored.push(...await store(files)); return stored } })
    await save(task)
    after?.()
  } catch (err) { await drop(stored); throw err }
  return task
}

const mine = (rights) => { if (!rights.assignee) throw new TaskError('Only the person doing the task can do that', 403) }
const canReview = (rights) => { if (!rights.review) throw new TaskError(rights.assignee ? 'You can\'t check your own work' : 'You can\'t check this task', 403) }
const canManage = (rights) => { if (!rights.manage) throw new TaskError('Only whoever gave the task can do that', 403) }

const ACTIONS = {
  accept({ me, task, rights }) {
    mine(rights); needOpen(task)
    if (task.assignmentStatus === 'ACCEPTED') return null
    begin(task); log(task, me, 'accepted the task')
    return null
  },

  decline({ me, task, rights, body }) {
    mine(rights); needOpen(task)
    if (rights.self) throw new TaskError('This is your own task. Delete it instead')
    if (task.submissions.length) throw new TaskError('You already handed in work on this task, so it can\'t be declined any more')
    const reason = textOf(body.reason, { max: LIMITS.reason, what: 'The reason', field: 'reason' })
    Object.assign(task, { assignmentStatus: 'DECLINED', declinedAt: new Date(), declineReason: reason, status: 'TODO' })
    log(task, me, `declined the task${reason ? `: ${clip(reason, 200)}` : ''}`)
    return () => tellCheckers(me, task, { title: `${me.name} declined a task`, message: clip(`${task.title}${reason ? `: ${reason}` : ''}`) })
  },

  start({ me, task, rights }) {
    mine(rights); needOpen(task); begin(task)
    if (task.status === 'IN_PROGRESS') return null
    task.status = 'IN_PROGRESS'; log(task, me, 'started')
    return null
  },

  pause({ me, task, rights }) {
    mine(rights); needOpen(task)
    if (task.status === 'TODO') return null
    task.status = 'TODO'; log(task, me, 'put it back to do')
    return null
  },

  check({ task, rights, body }) {
    if (!rights.assignee && !rights.manage) throw new TaskError('You can\'t tick this', 403)
    if (rights.assignee) needOpen(task)
    const step = task.checklist.id(str(body.id))
    if (!step) throw new TaskError('That step is no longer there', 404)
    step.doneAt = body.done ? step.doneAt ?? new Date() : null
    if (rights.assignee && body.done) { begin(task); if (task.status === 'TODO') task.status = 'IN_PROGRESS' }
    return null
  },

  /** Hand in. `loose`: pressed in the phone app, which has no form for it yet. */
  async submit({ me, task, rights, body, keep }) {
    if (!rights.assignee && !(body.loose && rights.manage)) mine(rights)
    needOpen(task)
    if (task.submissions.length >= LIMITS.submissions) throw new TaskError('Too many hand-ins on one task')
    const note = textOf(body.note, { max: LIMITS.note, what: 'The note', field: 'note' }), links = linksOf(body.links), files = await keep()
    if (!note && !links.length && !files.length && !body.loose) throw new TaskError('Say what you did, or add a file or link', 422, 'note')
    begin(task)
    const again = task.submissions.length > 0
    task.submissions.push({ by: me.uid, name: me.name, at: new Date(), note, links, files: [...files], dueAt: deadlineOf(task) })
    if (task.timeRequest?.state === 'OPEN') task.timeRequest = null
    if (rights.self) {
      task.status = 'COMPLETED'; log(task, me, 'finished')
      return null
    }
    task.status = 'IN_REVIEW'; log(task, me, again ? 'handed it in again' : 'handed it in')
    return () => tellCheckers(me, task, { title: `${me.name} handed in a task`, message: clip(task.title) })
  },

  /** Take a hand-in back before it is checked. */
  async withdraw({ me, task, rights }) {
    mine(rights)
    if (task.status !== 'IN_REVIEW') throw new TaskError('There is nothing to take back')
    const last = task.submissions.at(-1)
    const gone = last && !last.review ? last.files.map(f => ({ key: f.key })) : []
    if (last && !last.review) task.submissions.pull(last._id)
    task.status = 'IN_PROGRESS'; log(task, me, 'took the hand-in back')
    return () => { quietly('withdraw', () => drop(gone)) }
  },

  /** Ask for a later deadline. */
  askTime({ me, task, rights, body }) {
    mine(rights); needOpen(task)
    if (rights.self) throw new TaskError('This is your own task. Change its deadline instead')
    const due = dueOf(body.due), reason = textOf(body.reason, { max: LIMITS.reason, what: 'The reason', field: 'reason', required: true })
    if (!due.dueDate) throw new TaskError('Pick the day you need', 422, 'due')
    if (due.dueDate < new Date() || (task.dueDate && due.dueDate <= deadlineOf(task))) throw new TaskError('Pick a later day than the deadline', 422, 'due')
    task.timeRequest = { at: new Date(), reason, ...due, state: 'OPEN' }
    log(task, me, `asked for time until ${dueText(due)}: ${clip(reason, 200)}`)
    return () => tellCheckers(me, task, { title: `${me.name} asks for more time`, message: clip(`${task.title}, until ${dueText(due)}: ${reason}`) })
  },

  answerTime({ me, task, rights, body }) {
    canReview(rights)
    const ask = task.timeRequest
    if (ask?.state !== 'OPEN') throw new TaskError('Nobody is asking for more time on this task')
    const note = textOf(body.note, { max: LIMITS.reason, what: 'The note', field: 'note' })
    Object.assign(ask, { state: body.give ? 'GIVEN' : 'REFUSED', answeredAt: new Date(), note })
    if (body.give) {
      const due = body.due ? dueOf(body.due) : { dueDate: ask.dueDate, dueHasTime: !!ask.dueHasTime }
      if (!due.dueDate || due.dueDate < new Date()) throw new TaskError('Pick a day that is still to come', 422, 'due')
      setDue(task, due)
    }
    log(task, me, body.give ? `gave time until ${dueText(task)}` : `did not move the deadline${note ? `: ${clip(note, 200)}` : ''}`)
    return () => { quietly('answerTime', async () => tell(me, [await assigneeUser(task)], { title: body.give ? `New deadline: ${dueText(task)}` : 'The deadline stays as it is', message: clip(`${task.title}${note ? `: ${note}` : ''}`), task })) }
  },

  /** Check the work: done with stars, or back with what is missing. */
  review({ me, task, rights, body }) {
    canReview(rights)
    if (task.status !== 'IN_REVIEW') throw new TaskError('There is nothing handed in to check')
    const approve = body.decision === 'APPROVE'
    if (!approve && body.decision !== 'RETURN') throw new TaskError('Say whether it is done')
    const note = textOf(body.note, { max: LIMITS.note, what: 'The note', field: 'note' })
    const rating = body.rating ? ratingOf(body.rating) : null
    if (approve && !rating && !body.loose) throw new TaskError('Give it stars first', 422, 'rating')
    if (!approve && !note && !body.loose) throw new TaskError('Write what is missing or wrong', 422, 'note')
    const last = task.submissions.at(-1), at = new Date()
    if (last) last.review = { by: me.uid, name: me.name, at, decision: body.decision, rating: approve ? rating : null, note }
    if (approve) {
      task.status = 'COMPLETED'; task.rating = rating
      log(task, me, `accepted the work${rating ? ` with ${rating} ${rating === 1 ? 'star' : 'stars'}` : ''}`)
    } else {
      task.status = 'IN_PROGRESS'
      const due = body.due ? dueOf(body.due) : null
      if (due?.dueDate && due.dueDate < at) throw new TaskError('That deadline has already passed', 422, 'due')
      if (due?.dueDate) setDue(task, due)
      // Sent back after its deadline: without a new one they would be late the same minute.
      else if (task.dueDate && deadlineOf(task) < at) setDue(task, { dueDate: endOfDay(at, 1), dueHasTime: false })
      log(task, me, `sent it back${note ? `: ${clip(note, 200)}` : ''}`)
    }
    return () => { quietly('review', async () => tell(me, [await assigneeUser(task)], approve
      ? { title: `Done${rating ? `, ${'★'.repeat(rating)}` : ''}`, message: clip(`${task.title}${note ? `: ${note}` : ''}`), task }
      : { title: 'Sent back to you', message: clip(`${task.title}: ${note ?? ''}${task.dueDate ? ` Due ${dueText(task)}` : ''}`), task })) }
  },

  /** Stars given or changed after the task was finished. */
  rate({ me, task, rights, body }) {
    canReview(rights)
    if (task.status !== 'COMPLETED') throw new TaskError('Only finished work gets stars')
    if (!task.assignedEmployeeId) throw new TaskError('Nobody was given this task')
    const rating = ratingOf(body.rating), was = task.rating
    if (rating === was && body.note === undefined) return null
    task.rating = rating
    const last = task.submissions.at(-1)
    if (last) last.review = { by: me.uid, name: me.name, at: last.review?.at ?? new Date(), decision: 'APPROVE', rating, note: body.note === undefined ? last.review?.note ?? null : textOf(body.note, { max: LIMITS.note, what: 'The note', field: 'note' }) }
    if (rating !== was) log(task, me, was ? `changed the stars from ${was} to ${rating}` : `gave ${rating} ${rating === 1 ? 'star' : 'stars'}`)
    return () => { if (rating !== was) quietly('rate', async () => tell(me, [await assigneeUser(task)], { title: '★'.repeat(rating), message: clip(task.title), task })) }
  },

  /** Finished without a hand-in: work nobody was given, or that the giver saw done. */
  finish({ me, task, rights, body }) {
    if (!rights.self) { canManage(rights); if (rights.assignee) throw new TaskError('Hand it in: someone else checks it', 403) }
    if (task.status === 'IN_REVIEW' && !rights.self) return ACTIONS.review({ me, task, rights, body: { ...body, decision: 'APPROVE', loose: true } })
    needOpen(task)
    task.status = 'COMPLETED'
    if (body.rating && !rights.self && task.assignedEmployeeId) task.rating = ratingOf(body.rating)
    if (task.timeRequest?.state === 'OPEN') task.timeRequest = null
    log(task, me, rights.self ? 'finished' : 'marked it done')
    return () => { if (!rights.self) quietly('finish', async () => tell(me, [await assigneeUser(task)], { title: 'Marked as done', message: clip(task.title), task })) }
  },

  cancel({ me, task, rights, body }) {
    canManage(rights)
    if (task.status === 'CANCELLED') return null
    const note = textOf(body.note, { max: LIMITS.reason, what: 'The reason', field: 'note' })
    task.status = 'CANCELLED'; log(task, me, `cancelled the task${note ? `: ${clip(note, 200)}` : ''}`)
    return () => { quietly('cancel', async () => tell(me, [await assigneeUser(task)], { title: 'Task cancelled', message: clip(`${task.title}${note ? `: ${note}` : ''}`), task })) }
  },

  reopen({ me, task, rights }) {
    canManage(rights)
    if (isOpen(task) || task.status === 'IN_REVIEW') return null
    task.status = 'IN_PROGRESS'; task.rating = null
    if (task.dueDate && deadlineOf(task) < new Date()) setDue(task, { dueDate: endOfDay(new Date(), 1), dueHasTime: false })
    log(task, me, 'opened it again')
    return () => { quietly('reopen', async () => tell(me, [await assigneeUser(task)], { title: 'Task opened again', message: clip(`${task.title}${task.dueDate ? `. Due ${dueText(task)}` : ''}`), task })) }
  },
}

function ratingOf(value) {
  const n = Number(value)
  if (!Number.isInteger(n) || n < 1 || n > 5) throw new TaskError('Stars go from 1 to 5', 422, 'rating')
  return n
}

/**
 * A plain status, as older clients send it → the action it stands for. The person doing a
 * task hands it in by setting it to done: it is finished once it has been checked.
 */
export async function moveTo({ me, task, rights, status }) {
  if (!STATUSES.includes(status)) throw new TaskError('Invalid status')
  if (status === task.status) return task
  const go = (action, extra) => act({ me, task, rights, body: { action, loose: true, ...extra } })
  if (status === 'CANCELLED') return go('cancel')
  if (rights.assignee && !rights.self && !(rights.manage && (task.status === 'COMPLETED' || task.status === 'CANCELLED'))) {
    if (status === 'IN_REVIEW' || status === 'COMPLETED') return task.status === 'IN_REVIEW' ? task : go('submit')
    if (task.status === 'IN_REVIEW') await go('withdraw')
    return task.status === status ? task : go(status === 'TODO' ? 'pause' : 'start')
  }
  if (!rights.manage) throw new TaskError('You can\'t change this task', 403)
  if (status === 'COMPLETED') return go('finish')
  if (status === 'IN_REVIEW') {
    if (!isOpen(task)) await go('reopen')
    return go('submit')
  }
  if (task.status === 'IN_REVIEW' && !rights.self) { await go('review', { decision: 'RETURN' }); if (status === 'IN_PROGRESS') return task }
  if (!isOpen(task)) await go('reopen')
  if (task.status === status) return task
  task.status = status
  log(task, me, status === 'TODO' ? 'put it back to do' : 'set it to in progress')
  return save(task)
}

/**
 * lib/tasks/performance.js — SERVER-ONLY: how employees do on their tasks, from their
 * tasks and their work on support tickets. Worked out fresh each time, so a changed
 * deadline, star or leave shows at once. The rules are in score.js.
 */
import { Employee, Leave, SupportTicket, Task, TicketTask } from '@/models'
import { dhakaDate, dhakaMonthStart, dhakaParts, parseDhakaDay } from '@/lib/dhakaTime'
import { isOpen } from './constants'
import { leaveDays } from './deadline'
import { scoreOf, summarise, taskFacts, ticketWorkFacts } from './score'
import { TaskError } from './access'
import { getRules } from './weights'
import { projectMap } from './share'

const str = (v) => String(v?._id ?? v ?? '')
const MONTHS = 6

/** ?startDate&endDate → { start, end }; a side that is not sent is open, so neither means all time. */
export function periodOf(params, now = new Date()) {
  const a = params.get('startDate'), b = params.get('endDate')
  const from = a ? parseDhakaDay(a) : null, to = b ? parseDhakaDay(b) : null
  if ((a && !from) || (b && !to)) throw new TaskError('Invalid date range')
  return { start: from?.start ?? null, end: to?.next ?? null, now }
}

/** Finished work counts on the day it was finished; unfinished late work in every period since its deadline. */
const counts = (s, { start, end }) => (s.open ? !end || s.at < end : (!start || s.at >= start) && (!end || s.at < end))

const SELECT = 'title status priority dueDate dueHasTime assignedEmployeeId assignmentStatus createdBy reviewerId projectId share completedAt updatedAt createdAt givenAt rating timeRequest.state timeRequest.at submissions.at submissions.by submissions.dueAt submissions.review.decision'

/** Every scored piece of work of these employees. */
async function load(employees, now = new Date()) {
  const ids = employees.map(e => e._id), users = employees.map(e => e.userId?._id).filter(Boolean)
  const [tasks, works, leaves, rules] = await Promise.all([
    Task.find({ assignedEmployeeId: { $in: ids } }).select(SELECT).lean(),
    TicketTask.find({ userId: { $in: users } }).lean(),
    Leave.find({ employeeId: { $in: ids }, status: 'APPROVED' }).select('employeeId startDate endDate').lean(),
    getRules(),
  ])
  const { weights, start } = rules
  const tickets = new Map((await SupportTicket.find({ _id: { $in: works.map(w => w.ticketId) } }).select('number subject urgency').lean()).map(t => [str(t._id), t]))
  const byEmployee = new Map(employees.map(e => [str(e._id), { e, leaves: [], rows: [], open: 0, waiting: 0 }]))
  const byUser     = new Map([...byEmployee.values()].map(x => [str(x.e.userId), x]))
  for (const l of leaves) byEmployee.get(str(l.employeeId))?.leaves.push(l)
  for (const x of byEmployee.values()) x.leave = leaveDays(x.leaves)
  for (const t of tasks) {
    const x = byEmployee.get(str(t.assignedEmployeeId))
    if (isOpen(t) && t.assignmentStatus !== 'DECLINED') x.open++
    if (t.status === 'IN_REVIEW') x.waiting++
    const facts = taskFacts(t, { userId: str(x.e.userId), leave: x.leave, start, now }), s = facts && scoreOf(facts, weights)
    if (s) x.rows.push({ ...s, kind: 'TASK', task: t, returns: facts.returns })
  }
  for (const w of works) {
    const x = byUser.get(str(w.userId)), ticket = tickets.get(str(w.ticketId))
    if (!x || !ticket) continue
    if (w.status !== 'DONE') x.open++
    const facts = ticketWorkFacts(w, { urgency: ticket.urgency, leave: x.leave, start, now }), s = facts && scoreOf(facts, weights)
    if (s) x.rows.push({ ...s, kind: 'TICKET', work: w, ticket })
  }
  return { people: [...byEmployee.values()], rules }
}

const PERSON = { path: 'userId', select: 'name avatar isActive' }
const face = (e) => ({ employeeId: str(e._id), userId: str(e.userId), name: e.userId?.name ?? 'Former employee', avatar: e.userId?.avatar ?? null, role: e.designation || e.position || null, department: e.department ?? null, left: !!e.resigned })

/** The table: one line per employee. */
export async function teamPerformance(params) {
  const period = periodOf(params)
  const employees = (await Employee.find({}).select('userId designation position department resigned').populate(PERSON).lean()).filter(e => e.userId)
  const { people, rules } = await load(employees, period.now)
  const before = period.start && period.end ? { start: new Date(period.start - (period.end - period.start)), end: period.start } : null
  const rows = people.map(x => {
    const now = summarise(x.rows.filter(r => counts(r, period)))
    // The same number of days just before, for the arrow. Late work of today says nothing about then.
    const then = before ? summarise(x.rows.filter(r => !r.open && counts(r, before))) : null
    return { ...face(x.e), ...now, open: x.open, waiting: x.waiting, change: then?.score !== null && then?.score !== undefined && now.score !== null ? now.score - then.score : null }
  }).filter(r => !r.left || r.count)
  const scored = people.flatMap(x => x.rows.filter(r => counts(r, period)))
  return { data: rows, team: summarise(scored), weights: rules.weights, from: rules.from, departments: [...new Set(rows.map(r => r.department).filter(Boolean))].sort() }
}

/** One employee: the result, its parts, the last months, and the work it comes from. */
export async function personPerformance(session, employeeId, params) {
  const period = periodOf(params)
  const e = await Employee.findById(employeeId).select('userId designation position department resigned').populate(PERSON).lean()
  if (!e?.userId) throw new TaskError('Employee not found', 404)
  const { people: [x], rules } = await load([e], period.now)
  const rows = x.rows.filter(r => counts(r, period)).sort((a, b) => b.open - a.open || new Date(b.at) - new Date(a.at))
  const projects = await projectMap(session, rows.filter(r => r.kind === 'TASK').map(r => r.task))
  const { year, month } = dhakaParts(period.now)
  const months = Array.from({ length: MONTHS }, (_, i) => {
    const start = dhakaDate(year, month - (MONTHS - 1 - i), 1), end = dhakaMonthStart(start, 1)
    const s = summarise(x.rows.filter(r => counts(r, { start, end })))
    return { month: start.toISOString(), score: s.score, count: s.count }
  })
  return {
    person: face(e), result: { ...summarise(rows), open: x.open, waiting: x.waiting }, months, weights: rules.weights, from: rules.from,
    work: rows.map(r => ({
      id: str((r.task ?? r.work)._id), kind: r.kind, title: (r.task ?? r.work).title, href: r.kind === 'TASK' ? `/admin/tasks/${r.task._id}` : `/admin/support/${r.ticket._id}`,
      project: r.kind === 'TASK' ? projects.get(str(r.task._id)) : null, ticket: r.ticket ? { number: r.ticket.number, subject: r.ticket.subject } : null,
      priority: r.kind === 'TASK' ? r.task.priority : r.ticket.urgency, score: r.score, parts: r.parts, lateDays: r.lateDays, returns: r.returns ?? null, rating: r.rating ?? null, open: r.open, at: r.at,
    })),
  }
}

/** Open and late work per employee, for picking who gets the next task. */
export async function workload(employeeIds, now = new Date()) {
  const employees = await Employee.find({ _id: { $in: employeeIds } }).select('userId').lean()
  const { people } = await load(employees, now)
  return new Map(people.map(x => [str(x.e._id), { open: x.open + x.waiting, late: x.rows.filter(r => r.open).length, away: x.leave.has(new Date(now.getTime() + 6 * 3_600_000).toISOString().slice(0, 10)) }]))
}

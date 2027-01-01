/** lib/support/query.js — SERVER-ONLY: filters and pages of the ticket and task lists. */
import { Client, SupportTicket, TicketTask, Project, User } from '@/models'
import { ciContains } from '@/lib/searchMatch'
import { codeContains } from '@/lib/codes'
import { rangeFromParams } from '@/lib/dateRange'
import { isValidObjectId } from '@/lib/objectId'
import { TicketError } from './access'
import { STATUSES, TASK_STATUSES, URGENCIES } from './constants'

export const pageOf = (params, def = 20) => {
  const limit = Math.min(100, Math.max(1, Number.parseInt(params.get('limit'), 10) || def))
  const page  = Math.max(1, Number.parseInt(params.get('page'), 10) || 1)
  return { page, limit, skip: (page - 1) * limit }
}
export const metaOf = ({ page, limit }, total) => ({ page, limit, total, pages: Math.max(1, Math.ceil(total / limit)) })

export function rangeOf(params) {
  const { range, error } = rangeFromParams(params)
  if (error) throw new TicketError(error)
  return range
}

/** What someone typed → a condition on tickets: number, subject, project, customer or a person on it. */
export async function ticketSearch(q, { customer = true, people = customer } = {}) {
  const term = String(q ?? '').trim().slice(0, 100)
  if (!term) return null
  const rx = ciContains(term)
  // null when nothing but separators was typed: such a clause would match records without a number.
  const code = (field) => { const c = codeContains(term); return c ? [{ [field]: c }] : [] }
  const [projects, clients] = await Promise.all([
    Project.find({ $or: [{ name: rx }, ...code('projectCode')] }).distinct('_id'),
    customer ? User.find({ name: rx, role: 'CLIENT' }).distinct('_id').then(users => Client.find({ $or: [{ company: rx }, { contactPerson: rx }, ...code('clientCode'), { userId: { $in: users } }] }).distinct('_id')) : [],
  ])
  return { $or: [
    ...code('number'), { subject: rx }, { projectId: { $in: projects } },
    ...(customer ? [{ clientId: { $in: clients } }] : []),
    ...(people ? [{ 'people.name': rx }] : []),
  ] }
}

const oneOf = (value, allowed) => { const list = String(value ?? '').split(',').filter(v => allowed.includes(v)); return list.length ? { $in: list } : null }

/** The team's ticket list. `scope` is what this person may see at all. */
export async function teamTicketFilter(params, { scope, userId }) {
  const and = [scope]
  const search = await ticketSearch(params.get('search'))
  if (search) and.push(search)
  const urgency = oneOf(params.get('urgency'), URGENCIES)
  if (urgency) and.push({ urgency })
  if (params.get('who') === 'me')   and.push({ 'people.userId': userId })
  if (params.get('who') === 'none') and.push({ 'people.0': { $exists: false } })
  for (const key of ['projectId', 'clientId']) if (isValidObjectId(params.get(key))) and.push({ [key]: params.get(key) })
  if (params.get('about')) and.push({ productId: String(params.get('about')).slice(0, 60) })
  const range = rangeOf(params)
  if (range) and.push({ createdAt: range })
  return { $and: and }
}

/** Status is counted for the tabs, so it comes on top of the other filters. */
export const statusFilter = (value) => (value === 'ACTIVE' ? { status: { $ne: 'RESOLVED' } } : STATUSES.includes(value) ? { status: value } : {})

export const SORTS = {
  urgent: { urgencyRank: -1, lastMessageAt: 1, _id: 1 },
  recent: { lastMessageAt: -1, _id: -1 },
  oldest: { createdAt: 1, _id: 1 },
}

export async function statusCounts(filter) {
  const rows = await SupportTicket.aggregate([{ $match: SupportTicket.find(filter).cast(SupportTicket) }, { $group: { _id: '$status', n: { $sum: 1 } } }])
  const counts = Object.fromEntries(STATUSES.map(s => [s, 0]))
  for (const r of rows) counts[r._id] = r.n
  counts.ACTIVE = counts.OPEN + counts.IN_PROGRESS + counts.WAITING
  counts.ALL = counts.ACTIVE + counts.RESOLVED
  return counts
}

/** Work across tickets. Without the right to see every ticket people get the work on theirs. */
export async function taskFilter(params, { scope, userId }) {
  const and = []
  const everything = !Object.keys(scope).length
  if (!everything) and.push({ ticketId: { $in: await SupportTicket.find(scope).distinct('_id') } })
  if (params.get('who') === 'me') and.push({ userId })
  else if (isValidObjectId(params.get('userId'))) and.push({ userId: params.get('userId') })
  const q = String(params.get('search') ?? '').trim().slice(0, 100)
  if (q) {
    const rx = ciContains(q)
    const [tickets, users] = await Promise.all([ticketSearch(q, { people: false }).then(f => SupportTicket.find(f).distinct('_id')), SupportTicket.aggregate([{ $unwind: '$people' }, { $match: { 'people.name': rx } }, { $group: { _id: '$people.userId' } }])])
    and.push({ $or: [{ title: rx }, { ticketId: { $in: tickets } }, { userId: { $in: users.map(u => u._id) } }] })
  }
  const range = rangeOf(params)
  if (range) and.push({ dueDate: range })
  return and.length ? { $and: and } : {}
}
export function taskStatus(value) {
  if (value === 'ACTIVE') return { status: { $ne: 'DONE' } }
  if (value === 'LATE')   return { status: { $ne: 'DONE' }, dueDate: { $ne: null, $lt: new Date() } }
  return TASK_STATUSES.includes(value) ? { status: value } : {}
}
export async function taskCounts(filter) {
  const count = (v) => TicketTask.countDocuments({ $and: [filter, taskStatus(v)] })
  const [ACTIVE, LATE, DONE, ALL] = await Promise.all([count('ACTIVE'), count('LATE'), count('DONE'), count('ALL')])
  return { ACTIVE, LATE, DONE, ALL }
}

/**
 * lib/tasks/query.js — SERVER-ONLY: the task panel's list. Three kinds of work in one:
 *   TASK    a Task
 *   TICKET  a piece of work on a support ticket (TicketTask)
 *   WATCH   a support ticket someone was added to without a piece of work of their own
 *
 * Searching and filtering happen on the finished rows, so a search can only ever find
 * what the person is shown: a project that is kept from them never answers to its name.
 */
import { Client, Project, SupportTicket, Task, TicketTask, User } from '@/models'
import { inRange } from '@/lib/dateRange'
import { codeIncludes } from '@/lib/searchMatch'
import { parseDhakaDay } from '@/lib/dhakaTime'
import { isStaff, ticketScope } from '@/lib/support/access'
import { metaOf, pageOf } from '@/lib/support/query'
import { PRIORITIES, PRIORITY, isOpen } from './constants'
import { deadlineOf } from './deadline'
import { TaskError, rightsOn, taskScope } from './access'
import { peopleMap } from './serialize'
import { projectMap } from './share'
import { beforeStart } from './score'
import { getRules } from './weights'

const str = (v) => String(v?._id ?? v ?? '')
const CAP = 5000
export const VIEWS = ['mine', 'given', 'all']
export const TABS  = ['TODO', 'LATE', 'CHECK', 'DONE', 'ALL']

const TASK_FIELDS = 'title description status priority dueDate dueHasTime projectId assignedEmployeeId assignmentStatus createdBy reviewerId share completedAt createdAt givenAt rating checklist.doneAt timeRequest.state submissions.at submissions.review.decision'

async function taskRows(me, now, start) {
  const tasks = await Task.find(taskScope(me)).select(TASK_FIELDS).sort({ createdAt: -1 }).limit(CAP).lean()
  const [projects, people] = await Promise.all([projectMap(me.session, tasks), peopleMap(tasks.map(t => t.assignedEmployeeId))])
  return tasks.map(t => {
    const due = deadlineOf(t), person = people.get(str(t.assignedEmployeeId)) ?? null, rights = rightsOn(me, t)
    const open = isOpen(t), declined = open && t.assignmentStatus === 'DECLINED', subs = t.submissions ?? []
    return {
      kind: 'TASK', id: str(t._id), href: `/admin/tasks/${t._id}`, title: t.title, text: t.description, priority: t.priority, status: t.status,
      due, dueHasTime: !!t.dueHasTime, late: open && !declined && !!due && due < now, at: t.createdAt, doneAt: t.completedAt ?? null, handedAt: subs.at(-1)?.at ?? null,
      person: person && { userId: person.userId, name: person.name, avatar: person.avatar, kind: 'EMPLOYEE' }, mine: rights.assignee && !declined, given: !rights.assignee && (rights.giver || rights.checker),
      project: projects.get(str(t._id)), ticket: null, rating: t.rating ?? null, steps: t.checklist?.length ? { done: t.checklist.filter(c => c.doneAt).length, total: t.checklist.length } : null,
      isNew: open && t.assignmentStatus === 'ASSIGNED' && !!person, declined, returned: open && subs.at(-1)?.review?.decision === 'RETURN', asksTime: open && t.timeRequest?.state === 'OPEN', canRate: rights.review && t.status === 'COMPLETED' && !t.rating && !!person && !beforeStart(t, start),
    }
  })
}

const clientName = (c) => c?.company || c?.contactPerson || c?.userId?.name || c?.clientCode || 'Customer'

async function ticketRows(me, now, start) {
  const session = me.session
  if (!isStaff(session)) return []
  const scope   = await ticketScope(session)
  const tickets = await SupportTicket.find(scope).select('number subject urgency status clientId projectId people createdAt resolvedAt').sort({ createdAt: -1 }).limit(CAP).lean()
  if (!tickets.length) return []
  const ids = tickets.map(t => t._id)
  const [works, clients, projects, users] = await Promise.all([
    TicketTask.find({ ticketId: { $in: ids } }).sort({ createdAt: -1 }).limit(CAP).lean(),
    Client.find({ _id: { $in: tickets.map(t => t.clientId) } }).select('company contactPerson clientCode userId').populate({ path: 'userId', select: 'name' }).lean(),
    Project.find({ _id: { $in: tickets.map(t => t.projectId).filter(Boolean) } }).select('name projectCode').lean(),
    User.find({ _id: { $in: tickets.flatMap(t => t.people.map(p => p.userId)) } }).select('avatar').lean(),
  ])
  const byId = new Map(tickets.map(t => [str(t._id), t])), client = new Map(clients.map(c => [str(c._id), clientName(c)]))
  const project = new Map(projects.map(p => [str(p._id), { id: str(p._id), name: p.name, code: p.projectCode ?? null, open: false }]))
  const avatar  = new Map(users.map(u => [str(u._id), u.avatar ?? null]))
  const person  = (t, userId) => { const p = t.people.find(x => str(x.userId) === str(userId)); return { userId: str(userId), name: p?.name ?? 'No longer on the ticket', avatar: avatar.get(str(userId)) ?? null, kind: p?.kind ?? 'EMPLOYEE' } }
  const base    = (t) => ({
    href: `/admin/support/${t._id}`, priority: t.urgency, dueHasTime: false, project: project.get(str(t.projectId)) ?? null, steps: null, isNew: false, declined: false, returned: false, asksTime: false, handedAt: null,
    ticket: { id: str(t._id), number: t.number, subject: t.subject, client: client.get(str(t.clientId)) ?? 'Customer' },
  })
  const mayRate = (t) => me.manageTickets || str(t.createdBy) === me.uid
  const rows = works.map(w => {
    const t = byId.get(str(w.ticketId)), done = w.status === 'DONE', due = w.dueDate ?? null, mine = str(w.userId) === me.uid
    return { kind: 'TICKET', id: str(w._id), ...base(t), title: w.title, text: null, status: done ? 'COMPLETED' : w.status, due, late: !done && !!due && due < now, at: w.createdAt, doneAt: w.doneAt ?? null,
      person: person(t, w.userId), mine, given: !mine && str(w.createdBy) === me.uid, rating: w.rating ?? null, canRate: done && !w.rating && !mine && mayRate(w) && !beforeStart(w, start) }
  })
  const busy = new Set(works.map(w => `${w.ticketId}:${w.userId}`))
  for (const t of tickets) for (const p of t.people) {
    if (busy.has(`${t._id}:${p.userId}`)) continue
    const done = t.status === 'RESOLVED', mine = str(p.userId) === me.uid
    rows.push({ kind: 'WATCH', id: `${t._id}-${p.userId}`, ...base(t), title: t.subject, text: null, status: done ? 'COMPLETED' : t.status === 'OPEN' ? 'TODO' : 'IN_PROGRESS', due: null, late: false, at: p.addedAt ?? t.createdAt, doneAt: t.resolvedAt ?? null,
      person: person(t, p.userId), mine, given: !mine && str(p.addedBy) === me.uid, rating: null, canRate: false })
  }
  return rows
}

const inTab = {
  TODO:  (r) => isOpen(r) && !r.declined,
  LATE:  (r) => r.late,
  CHECK: (r) => r.status === 'IN_REVIEW' || r.asksTime || r.declined,
  DONE:  (r) => r.status === 'COMPLETED',
  ALL:   () => true,
}

const num = (d, none) => (d ? new Date(d).getTime() : none)
const ORDER = {
  due:      (a, b) => num(a.due, Infinity) - num(b.due, Infinity) || PRIORITY[b.priority].weight - PRIORITY[a.priority].weight || num(b.at, 0) - num(a.at, 0),
  recent:   (a, b) => num(b.at, 0) - num(a.at, 0),
  priority: (a, b) => PRIORITY[b.priority].weight - PRIORITY[a.priority].weight || num(a.due, Infinity) - num(b.due, Infinity),
  done:     (a, b) => num(b.doneAt, 0) - num(a.doneAt, 0),
}

function matches(r, words, raw) {
  if (!words.length) return true
  const list = [r.title, r.text, r.person?.name, r.project?.name, r.project?.code, r.ticket?.number, r.ticket?.subject, r.ticket?.client].filter(Boolean)
  const all = list.join(' \n ').toLowerCase()
  return words.every(w => all.includes(w)) || [r.project?.code, r.ticket?.number].some(c => c && codeIncludes(c, raw))
}

/** The panel: one page of rows, the tab counts, and what the filters can offer. */
export async function listWork(me, params) {
  const now = new Date()
  const range = { from: params.get('startDate') || '', to: params.get('endDate') || '' }
  for (const d of [range.from, range.to]) if (d && !parseDhakaDay(d)) throw new TaskError('Invalid date range')
  const { start } = await getRules()
  const every = [...await taskRows(me, now, start), ...await ticketRows(me, now, start)]

  const open = (list) => list.filter(inTab.TODO).length
  const mine = every.filter(r => r.mine), given = every.filter(r => r.given)
  const views = { mine: open(mine), given: given.filter(inTab.CHECK).length, all: me.seesAll || me.leads.length || given.length ? every.filter(inTab.CHECK).length : null }
  let view = VIEWS.includes(params.get('view')) ? params.get('view') : me.seesAll && !mine.length ? 'all' : 'mine'
  if (view === 'all' && views.all === null) view = 'mine'
  const scope = view === 'mine' ? mine : view === 'given' ? given : every

  const options = (pick) => [...new Map(scope.map(pick).filter(Boolean).map(o => [o.id, o])).values()].sort((a, b) => a.name.localeCompare(b.name))
  const people   = view === 'mine' ? [] : options(r => r.person && { id: r.person.userId, name: r.person.name })
  const projects = options(r => r.project && { id: r.project.id, name: r.project.name })

  const raw = String(params.get('search') ?? '').trim().slice(0, 100), words = raw.toLowerCase().split(/\s+/).filter(Boolean)
  const who = params.get('person'), project = params.get('project'), kind = params.get('kind'), priority = params.get('priority')
  const rows = scope.filter(r => (!who || (who === 'none' ? !r.person : r.person?.userId === who)) && (!project || (project === 'none' ? !r.project && !r.ticket : r.project?.id === project))
    && (!kind || (kind === 'TASK') === (r.kind === 'TASK')) && (!PRIORITIES.includes(priority) || r.priority === priority) && inRange(r.due, range) && matches(r, words, raw))

  const tab = TABS.includes(params.get('tab')) ? params.get('tab') : 'TODO', page = pageOf(params, 25)
  const shown = rows.filter(inTab[tab]), sort = params.get('sort')
  shown.sort(tab === 'DONE' && !sort ? ORDER.done : ORDER[sort] ?? (tab === 'ALL' ? ORDER.recent : ORDER.due))
  return {
    data: shown.slice(page.skip, page.skip + page.limit).map(({ text, ...r }) => r),
    meta: metaOf(page, shown.length), counts: Object.fromEntries(TABS.map(t => [t, rows.filter(inTab[t]).length])),
    view, views, options: { people, projects }, can: { create: me.canCreate, give: me.canGive, performance: me.canSeePerformance },
  }
}

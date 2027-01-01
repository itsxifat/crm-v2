/** lib/mobile/today.js — one person's day: what is due, who to call, what is on. */
import { Task, Lead, OrganizerTodo, Attendance } from '@/models'
import { canDo } from '@/lib/rbac'
import { getOwnEmployeeId, attendanceDayKey } from '@/lib/hrAccess'
import { dhakaDayKey, dhakaDayStart } from '@/lib/dhakaTime'
import { findOccurrences } from '@/lib/organizer/events'
import { hydrateOccurrences } from '@/lib/organizer/refs'
import { projectMap } from '@/lib/tasks/share'
import { approvalCount } from './approvals'

const LIMIT = 8

export async function todayFor(session, now = new Date()) {
  const start = dhakaDayStart(now), end = dhakaDayStart(now, 1)
  const own = await getOwnEmployeeId(session)
  const none = Promise.resolve([])
  // Handed in is out of their hands until it is checked.
  const openTasks = { assignedEmployeeId: own, status: { $in: ['TODO', 'IN_PROGRESS'] }, assignmentStatus: { $ne: 'DECLINED' } }

  const [tasks, overdueTasks, leads, todos, occurrences, attendance, approvals] = await Promise.all([
    own && canDo(session, 'tasks.view')
      ? Task.find({ ...openTasks, dueDate: { $ne: null, $lt: end } }).sort({ dueDate: 1 }).limit(LIMIT)
        .select('title status priority dueDate projectId share').lean() : none,
    own && canDo(session, 'tasks.view') ? Task.countDocuments({ ...openTasks, dueDate: { $lt: start } }) : 0,
    // Follow-ups are personal: the leads assigned to this person, whatever their role.
    own && canDo(session, 'sales.leads.view')
      ? Lead.find({ assignedToId: own, status: { $nin: ['WON', 'LOST'] }, followUpDate: { $ne: null, $lt: end } })
        .sort({ followUpDate: 1 }).limit(LIMIT).select('name company status priority followUpDate').lean() : none,
    canDo(session, 'organizer.view')
      ? OrganizerTodo.find({ assigneeId: session.user.id, status: 'OPEN', dueDate: { $ne: null, $lt: end } })
        .sort({ dueDate: 1 }).limit(LIMIT).select('title dueDate organizerId').lean() : none,
    canDo(session, 'organizer.view')
      ? findOccurrences({ from: start, to: end }).then(r => hydrateOccurrences(r.pairs.slice(0, LIMIT))) : none,
    own ? Attendance.findOne({ employeeId: own, $or: [{ day: attendanceDayKey(now) }, { date: { $gte: start, $lt: end } }] })
      .select('status checkIn checkOut').lean() : null,
    approvalCount(session),
  ])

  const projects = await projectMap(session, tasks)

  const agenda = [
    ...occurrences.map(e => ({
      kind: 'EVENT', id: String(e.id ?? e.eventId), title: e.title, sub: e.location ?? e.organizer?.name ?? null,
      at: e.start, end: e.end, allDay: !!e.allDay, late: false,
      link: e.organizer?.id ? `/admin/organizer/${e.organizer.id}?tab=calendar` : '/admin/organizer',
    })),
    ...tasks.map(t => ({
      kind: 'TASK', id: String(t._id), title: t.title, sub: projects.get(String(t._id))?.name ?? null, at: t.dueDate, allDay: true,
      late: t.dueDate < start, priority: t.priority, status: t.status, link: `/admin/tasks?task=${t._id}`,
    })),
    ...leads.map(l => ({
      kind: 'LEAD', id: String(l._id), title: `Follow up with ${l.name}`, sub: l.company ?? null, at: l.followUpDate, allDay: true,
      late: l.followUpDate < start, priority: l.priority, link: `/admin/leads/${l._id}`,
    })),
    ...todos.map(t => ({
      kind: 'TODO', id: String(t._id), title: t.title, sub: null, at: t.dueDate, allDay: true,
      late: dhakaDayKey(t.dueDate) < dhakaDayKey(now), link: `/admin/organizer/${t.organizerId}?tab=todo`,
    })),
  ].sort((a, b) => Number(b.late) - Number(a.late) || Number(a.allDay) - Number(b.allDay) || new Date(a.at) - new Date(b.at))

  return { day: dhakaDayKey(now), agenda, overdueTasks, approvals, attendance: attendance ?? null }
}

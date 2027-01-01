/**
 * lib/tasks/access.js — SERVER-ONLY: who may see and do what with a task.
 *
 *   boss      Super Admin, or a manager with tasks.view: sees every task
 *   giver     whoever created it, and the person set to check it
 *   lead      the manager of the task's project
 *   assignee  the employee it is given to
 *
 * Boss, giver and lead manage a task (edit, move the deadline, cancel, check the work), but
 * nobody checks their own work: a manager who was given a task by someone else is just its
 * assignee there. Work someone gave themselves needs no check.
 */
import { Employee, Project, Task } from '@/models'
import { canDo } from '@/lib/rbac'
import { isValidObjectId } from '@/lib/objectId'

const STAFF = ['SUPER_ADMIN', 'MANAGER', 'EMPLOYEE']
const str = (v) => String(v?._id ?? v ?? '')

export class TaskError extends Error {
  constructor(message, status = 422, field) { super(message); this.status = status; this.field = field }
}

/** The signed-in staff member as the task code needs them. Throws when they have no task panel. */
export async function meOf(session) {
  const { id, role, name } = session.user
  if (!STAFF.includes(role) || !canDo(session, 'tasks.view')) throw new TaskError('You don\'t have access to tasks', 403)
  const [emp, led] = await Promise.all([
    Employee.findOne({ userId: id }).select('_id').lean(),
    Project.find({ projectManagerId: id }).distinct('_id'),
  ])
  return {
    session, uid: String(id), name, role, employeeId: emp ? String(emp._id) : null, leads: led,
    boss: role === 'SUPER_ADMIN' || role === 'MANAGER',
    canGive: canDo(session, 'tasks.create') && canDo(session, 'tasks.assign'), canCreate: canDo(session, 'tasks.create'),
    canSeePerformance: canDo(session, 'tasks.performance'), manageTickets: canDo(session, 'support.manage'),
  }
}

/** Mongo filter for the tasks this person may open. */
export function taskScope(me) {
  if (me.boss) return {}
  return { $or: [
    ...(me.employeeId ? [{ assignedEmployeeId: me.employeeId }] : []),
    { createdBy: me.uid }, { reviewerId: me.uid },
    ...(me.leads.length ? [{ projectId: { $in: me.leads } }] : []),
  ] }
}

/** What this person may do on a task (lean or loaded), or null when they may not see it. */
export function rightsOn(me, task) {
  const assignee = !!me.employeeId && str(task.assignedEmployeeId) === me.employeeId
  const giver    = str(task.createdBy) === me.uid
  const checker  = str(task.reviewerId ?? task.createdBy) === me.uid
  const lead     = !!task.projectId && me.leads.some(p => str(p) === str(task.projectId))
  if (!assignee && !giver && !checker && !lead && !me.boss) return null
  const self   = assignee && giver                       // their own to-do: nobody else is waiting for it
  const mayRun = me.boss || giver || checker || lead
  const manage = mayRun && (!assignee || self || me.role === 'SUPER_ADMIN') && (canDo(me.session, 'tasks.update') || self)
  return { assignee, giver, checker, self, manage, review: mayRun && !assignee, remove: manage && (canDo(me.session, 'tasks.delete') || (self && task.status !== 'COMPLETED')) }
}

/** Load a task with this person's rights; 404 when it is not theirs to see. */
export async function openTask(me, id, need) {
  const task = isValidObjectId(id) ? await Task.findById(id) : null
  const rights = task && rightsOn(me, task)
  if (!rights) throw new TaskError('Task not found', 404)
  if (need && !rights[need]) throw new TaskError({
    review: rights.assignee ? 'You can\'t check your own work' : 'You can\'t check this task',
    remove: 'You can\'t delete this task',
    assignee: 'This task is not yours',
  }[need] ?? 'You can\'t change this task', 403)
  return { task, rights }
}

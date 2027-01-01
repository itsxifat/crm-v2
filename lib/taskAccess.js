/**
 * lib/taskAccess.js — ownership scoping for task sub-resources.
 *
 * The /api/tasks/[id]/comments and /timesheets endpoints are used by both staff
 * (admin task board) and the freelancer assigned to a task. Without scoping,
 * ANY authenticated user — including clients/vendors — could read internal task
 * comments/timesheets or post fake ones for any task id. This guards that.
 */

import { Task, Freelancer } from '@/models'
import { canDo } from '@/lib/rbac'
import { isValidObjectId } from '@/lib/objectId'
import { meOf, rightsOn } from '@/lib/tasks/access'

const STAFF = ['SUPER_ADMIN', 'MANAGER', 'EMPLOYEE']

/**
 * Minimal fields to populate on a task's assignee (Employee / Freelancer).
 * The full profile carries salary, NID/passport, bank, phone, address, etc.
 */
export const TASK_ASSIGNEE_SELECT = 'userId designation'

/**
 * @returns {Promise<boolean>} whether the session may view/contribute to this task.
 *   • staff → whoever may open the task (lib/tasks/access.js)
 *   • freelancer → only if the task is assigned to them
 *   • client / vendor → never
 */
export async function canAccessTask(session, taskId) {
  const role = session?.user?.role
  if (!role) return false
  if (!isValidObjectId(taskId)) return false

  if (STAFF.includes(role)) {
    if (!canDo(session, 'tasks.view')) return false
    const task = await Task.findById(taskId).select('assignedEmployeeId createdBy reviewerId projectId status').lean()
    return !!task && !!rightsOn(await meOf(session), task)
  }

  if (role === 'FREELANCER') {
    const fr = await Freelancer.findOne({ userId: session.user.id }).select('_id').lean()
    if (!fr) return false
    const task = await Task.findById(taskId).select('assignedFreelancerId').lean()
    return !!task && String(task.assignedFreelancerId) === String(fr._id)
  }

  return false
}

/** True for internal staff roles (used to decide whether internal comments are visible). */
export function isStaff(session) {
  return STAFF.includes(session?.user?.role)
}

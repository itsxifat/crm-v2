/**
 * lib/projectAccess.js — access scoping for the internal /api/projects/:id/*
 * endpoints (detail, brief, discussion, milestones, ...).
 *
 * Middleware does not enforce roles on /api routes, so without this any
 * authenticated user (including clients of other companies and vendors) could
 * read any project's internal data by id. Clients have their own scoped routes
 * under /api/client/projects, so they (and vendors) are never allowed here.
 */

import { Project, Task, Employee } from '@/models'
import { canDo, seesOnlyOwn } from '@/lib/rbac'
import { isValidObjectId } from '@/lib/objectId'

/**
 * Who may see project money (value, paid, expenses, profit, renewal amounts).
 * Driven by the flat RBAC permissions — SUPER_ADMIN always, MANAGER by default,
 * EMPLOYEE only when their custom role / overrides grant it.
 */
export function canViewProjectFinancials(session) {
  return canDo(session, 'finance.overview.view')
}

/** Id of a ref that may be an ObjectId, a string, or a populated doc (with _id, or id after toJSON). */
function refId(ref) {
  if (ref == null) return ''
  if (typeof ref === 'string') return ref
  if (ref._bsontype === 'ObjectId' || ref._bsontype === 'ObjectID') return ref.toString()
  const id = ref._id ?? ref.id
  return id == null ? '' : String(id)
}

/** True when the user is the project's PM or on its team (project: lean, hydrated or populated). */
export function isOnProjectTeam(project, uid) {
  if (!project || !uid) return false
  const id = String(uid)
  return refId(project.projectManagerId) === id || (project.teamMembers ?? []).some(m => refId(m) === id)
}

/**
 * May this session view the given project's internal data?
 *   • SUPER_ADMIN → always
 *   • MANAGER     → needs projects.view
 *   • EMPLOYEE    → needs projects.view AND must be PM or team member, or have an open task
 *                   on it that was given with the whole project (lib/tasks/share.js);
 *                   any project when they also hold projects.assign
 *   • FREELANCER  → must be PM or team member
 *   • CLIENT / VENDOR → never (they use their own portal routes)
 *
 * @param {object} session
 * @param {string|object} projectOrId — project id, or a (lean/populated) project
 *        carrying _id/id, projectManagerId and teamMembers
 * @param {{ tasks?: boolean }} [opts] — tasks: false leaves out what a task opens: only
 *        people with access of their own may pass the project on to others
 * @returns {Promise<boolean>}
 */
export async function canAccessProject(session, projectOrId, { tasks = true } = {}) {
  const role = session?.user?.role
  const uid  = String(session?.user?.id ?? '')
  if (!role || !uid) return false
  if (role === 'SUPER_ADMIN') return true
  if (!['MANAGER', 'EMPLOYEE', 'FREELANCER'].includes(role)) return false
  if (role !== 'FREELANCER' && !canDo(session, 'projects.view')) return false
  if (role === 'MANAGER') return true
  if (role === 'EMPLOYEE' && !seesOnlyOwn(session, 'projects')) return true

  let project = projectOrId
  if (!project || typeof project !== 'object' || !('teamMembers' in project)) {
    const id = typeof projectOrId === 'object' ? (projectOrId?._id ?? projectOrId?.id) : projectOrId
    if (!isValidObjectId(id)) return false
    project = await Project.findById(id).select('projectManagerId teamMembers').lean()
  }
  if (!project) return false
  if (isOnProjectTeam(project, uid)) return true

  if (role === 'EMPLOYEE' && tasks) {
    const emp = await Employee.findOne({ userId: uid }).select('_id').lean()
    if (!emp) return false
    return !!(await Task.exists({
      projectId: project._id ?? project.id, assignedEmployeeId: emp._id,
      status: { $in: ['TODO', 'IN_PROGRESS', 'IN_REVIEW'] }, assignmentStatus: { $ne: 'DECLINED' },
      createdBy: { $ne: uid },                                             // nobody opens a project for themselves
      $or: [{ 'share.level': 'FULL' }, { share: { $exists: false } }],     // older tasks opened all of it
    }))
  }
  return false
}

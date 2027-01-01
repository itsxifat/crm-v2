/**
 * lib/tasks/share.js — SERVER-ONLY: how much of a project goes with a task.
 *
 * Someone on the project's team, and managers, see the project anyway. For everybody else
 * the task decides (Task.share): nothing at all, the ticked details, or the whole project
 * page while the task is open (lib/projectAccess.js). Everything that shows a task with its
 * project's name must take the name from projectNames() below.
 */
import { Client, Milestone, Project, User } from '@/models'
import { canAccessProject, canViewProjectFinancials } from '@/lib/projectAccess'
import { DEFAULT_SHARE, SHARE_FIELDS, SHARE_KEYS, SHARE_LEVELS } from './constants'
import { TaskError } from './access'

const str = (v) => String(v?._id ?? v ?? '')
const ACTIVE = ['TODO', 'IN_PROGRESS', 'IN_REVIEW']

/** What the giver chose → what is stored. Money needs the right to see project money. */
export function cleanShare(input, { money, current } = {}) {
  const level = SHARE_LEVELS.includes(input?.level) ? input.level : DEFAULT_SHARE.level
  if (level !== 'CHOSEN') return { level, fields: [] }
  const fields = SHARE_KEYS.filter(k => (Array.isArray(input?.fields) ? input.fields : DEFAULT_SHARE.fields).includes(k))
  if (fields.includes('value') && !money && !current?.fields?.includes('value')) throw new TaskError('You can\'t share the project value: you don\'t see project money yourself', 403, 'share')
  return fields.length ? { level, fields } : { level: 'TASK', fields: [] }
}

/** The details that go with a task for someone without access to the project itself. */
export function sharedFields(task) {
  // Tasks from before sharing existed opened the whole project; so they do until finished.
  const share = task.share?.level ? task.share : { level: 'FULL', fields: [] }
  if (share.level === 'TASK') return []
  if (share.level === 'CHOSEN') return share.fields ?? []
  return ACTIVE.includes(task.status) ? SHARE_KEYS.filter(k => !SHARE_FIELDS[k].money) : DEFAULT_SHARE.fields
}

const COLUMNS = 'name projectCode projectManagerId teamMembers'

/**
 * For a list of tasks: (task) => { id, name, code, open } | null. null also when the task has
 * a project this person is not told about. `open`: they may open the project page.
 */
export async function projectNames(session, tasks) {
  const ids = [...new Set(tasks.map(t => str(t.projectId)).filter(Boolean))]
  const projects = ids.length ? await Project.find({ _id: { $in: ids } }).select(COLUMNS).lean() : []
  const known = new Map()
  for (const p of projects) known.set(str(p._id), { p, standing: await canAccessProject(session, p, { tasks: false }) })
  const taskOpens = new Map()
  return async (task) => {
    const hit = known.get(str(task.projectId))
    if (!hit) return null
    const { p, standing } = hit, id = str(p._id)
    if (!standing && !sharedFields(task).includes('name')) return null
    if (!standing && !taskOpens.has(id)) taskOpens.set(id, await canAccessProject(session, p))
    return { id, name: p.name, code: p.projectCode ?? null, open: standing || taskOpens.get(id) }
  }
}

/** The same for many tasks at once: a Map from task id to the project (or null). */
export async function projectMap(session, tasks) {
  const nameOf = await projectNames(session, tasks)
  const out = new Map()
  for (const t of tasks) out.set(str(t._id ?? t.id), await nameOf(t))
  return out
}

async function detailsOf(project, fields, { money }) {
  const has = (k) => fields.includes(k)
  const [client, team, milestones] = await Promise.all([
    has('client') && project.clientId ? Client.findById(project.clientId).select('company contactPerson clientCode userId').populate({ path: 'userId', select: 'name' }).lean() : null,
    has('team') ? User.find({ _id: { $in: [project.projectManagerId, ...(project.teamMembers ?? [])].filter(Boolean) } }).select('name').lean() : [],
    has('milestones') ? Milestone.find({ projectId: project._id }).sort({ dueDate: 1, createdAt: 1 }).select('title completed dueDate').lean() : [],
  ])
  const lead = str(project.projectManagerId)
  return {
    ...(has('name')        && { name: project.name, code: project.projectCode ?? null }),
    ...(has('status')      && { status: project.status }),
    ...(has('dates')       && { startDate: project.startDate ?? null, deadline: project.deadline ?? null }),
    ...(has('description') && { description: project.description ?? null }),
    ...(has('brief')       && { brief: project.brief ?? null }),
    ...(has('client')      && { client: client ? client.company || client.contactPerson || client.userId?.name || client.clientCode || 'Customer' : null }),
    ...(has('team')        && { team: team.map(u => ({ name: u.name, lead: str(u._id) === lead })).sort((a, b) => b.lead - a.lead) }),
    ...(has('milestones')  && { milestones: milestones.map(m => ({ title: m.title, done: !!m.completed, dueDate: m.dueDate ?? null })) }),
    ...(has('files')       && { files: project.driveLink ?? null }),
    ...(has('value') && money && { value: project.budget ?? null, currency: project.currency ?? 'BDT' }),
  }
}

/** The project as this viewer sees it on the task page, or null when nothing is shared. */
export async function projectOnTask(session, task, rights) {
  if (!task.projectId) return null
  const project = await Project.findById(task.projectId).lean()
  if (!project) return null
  const standing = await canAccessProject(session, project, { tasks: false })
  const open     = standing || await canAccessProject(session, project)
  const fields   = standing ? DEFAULT_SHARE.fields : sharedFields(task)
  if (!fields.length && !open) return rights.manage ? { hidden: true } : null
  const shared = await detailsOf(project, fields, { money: true })
  return { id: open ? str(project._id) : null, open, standing, ...shared }
}

/** What could be shared, with its value, so the giver sees what they tick. */
export async function shareable(session, projectId) {
  const project = await Project.findById(projectId).lean()
  if (!project || !(await canAccessProject(session, project, { tasks: false }))) throw new TaskError('You can\'t give tasks on that project', 403, 'projectId')
  const money = canViewProjectFinancials(session)
  return { id: str(project._id), money, details: await detailsOf(project, SHARE_KEYS, { money }) }
}

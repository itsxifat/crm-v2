export const dynamic = 'force-dynamic'
import { Employee, Project, User } from '@/models'
import { ciContains } from '@/lib/searchMatch'
import { isValidObjectId } from '@/lib/objectId'
import { staffWith } from '@/lib/mobile/audience'
import { taskRoute } from '@/lib/tasks/http'
import { workload } from '@/lib/tasks/performance'

// GET /api/work/people?search=&projectId= — who can be given a task, with what they have on
// their plate. People on the project come first. ?for=check lists who can check work.
export const GET = taskRoute('GET /api/work/people', async ({ request, me }) => {
  const params = new URL(request.url).searchParams
  const q = String(params.get('search') ?? '').trim().slice(0, 100)
  if (params.get('for') === 'check') {
    const users = await User.find({ _id: { $in: await staffWith('tasks.view') }, isActive: true, ...(q ? { name: ciContains(q) } : {}) }).select('name avatar').sort({ name: 1 }).limit(100).lean()
    return { data: users.map(u => ({ userId: String(u._id), name: u.name, avatar: u.avatar ?? null })) }
  }
  const users = q ? await User.find({ name: ciContains(q) }).distinct('_id') : null
  const rows = (await Employee.find({ resigned: { $ne: true }, ...(me.canGive ? {} : { _id: me.employeeId }), ...(q ? { $or: [{ userId: { $in: users } }, { department: ciContains(q) }, { designation: ciContains(q) }, { position: ciContains(q) }] } : {}) })
    .select('userId designation position department').populate({ path: 'userId', select: 'name avatar isActive' }).limit(200).lean()).filter(e => e.userId && e.userId.isActive !== false)
  const [load, reach, project] = await Promise.all([
    workload(rows.map(e => e._id)), staffWith('tasks.view').then(ids => new Set(ids)),
    isValidObjectId(params.get('projectId')) ? Project.findById(params.get('projectId')).select('projectManagerId teamMembers').lean() : null,
  ])
  const team = new Set(project ? [project.projectManagerId, ...(project.teamMembers ?? [])].filter(Boolean).map(String) : [])
  return { data: rows.map(e => {
    const userId = String(e.userId._id), w = load.get(String(e._id)) ?? { open: 0, late: 0, away: false }
    return { id: String(e._id), userId, name: e.userId.name, avatar: e.userId.avatar ?? null, sub: [e.designation || e.position, e.department].filter(Boolean).join(', ') || null, me: userId === me.uid, onProject: team.has(userId), ready: reach.has(userId), ...w }
  }).sort((a, b) => b.ready - a.ready || b.onProject - a.onProject || a.name.localeCompare(b.name)) }
})

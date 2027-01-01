export const dynamic = 'force-dynamic'
import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import connectDB from '@/lib/mongodb'
import { Task, Project, Freelancer, Comment, Attachment } from '@/models'
import { resolveActiveClient } from '@/lib/clientAccess'
import { searchEncrypted } from '@/lib/searchMatch'
import { logActivity } from '@/lib/logActivity'
import { canDo } from '@/lib/rbac'
import { TASK_ASSIGNEE_SELECT, isStaff } from '@/lib/taskAccess'
import { rangeFromParams } from '@/lib/dateRange'
import { json } from '@/lib/mobile/http'
import { TaskError, meOf, taskScope } from '@/lib/tasks/access'
import { readInput, taskRoute } from '@/lib/tasks/http'
import { forCustomer, fromLegacy } from '@/lib/tasks/legacy'
import { legacyTask } from '@/lib/tasks/serialize'
import { createTasks } from '@/lib/tasks/service'
import { projectMap } from '@/lib/tasks/share'

// GET /api/tasks
export async function GET(request) {
  try {
    const session = await getServerSession(authOptions)
    if (!session) return NextResponse.json({ error: 'Unauthorised' }, { status: 401 })

    // Only staff, assigned freelancers and clients have a task view; everyone
    // else (VENDOR, unknown roles) gets nothing.
    const staff = isStaff(session)
    if (staff ? !canDo(session, 'tasks.view') : !['FREELANCER', 'CLIENT'].includes(session.user.role))
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 })

    await connectDB()

    const { searchParams } = new URL(request.url)
    const page      = parseInt(searchParams.get('page')      ?? '1',  10)
    const limit     = parseInt(searchParams.get('limit')     ?? '50', 10)
    const projectId = searchParams.get('projectId')
    const status    = searchParams.get('status')
    const search    = searchParams.get('search')
    const priority  = searchParams.get('priority')
    const skip      = (page - 1) * limit

    // title/description are encrypted → DB regex can't match them (handled in JS below)
    const filter = {}
    if (projectId) filter.projectId = projectId
    if (status)    filter.status    = status
    if (['LOW', 'MEDIUM', 'HIGH', 'URGENT'].includes(priority)) filter.priority = priority

    const { range, error: rangeError } = rangeFromParams(searchParams)
    if (rangeError) return NextResponse.json({ error: rangeError }, { status: 400 })
    if (range) filter.dueDate = range
    // A missing profile must match nothing — filtering on `null` would match
    // every unassigned task.
    if (session.user.role === 'FREELANCER') {
      const freelancer = await Freelancer.findOne({ userId: session.user.id }).select('_id').lean()
      if (freelancer) filter.assignedFreelancerId = freelancer._id
      else filter._id = null
    }

    // Employees get the tasks given to them and those they gave or check.
    if (staff) {
      const scope = taskScope(await meOf(session))
      if (scope.$or) filter.$and = [scope]
      // Asking for a project's tasks only answers for those whose project they are told about.
      if (projectId && scope.$or) {
        const asked = await Task.find(filter).select('projectId share status').lean()
        const known = await projectMap(session, asked)
        filter._id = { $in: asked.filter(t => known.get(String(t._id))).map(t => t._id) }
      }
    }

    if (session.user.role === 'CLIENT') {
      filter.isClientVisible = true
      const { clientId } = await resolveActiveClient(session)
      const clientProjects = clientId
        ? await Project.find({ clientId }).distinct('_id')
        : []
      filter.projectId = { $in: clientProjects }
    }

    const sort = { position: 1, createdAt: -1 }
    const populate = [
      { path: 'assignedEmployeeId', select: TASK_ASSIGNEE_SELECT, populate: { path: 'userId', select: 'name avatar' } },
      { path: 'assignedFreelancerId', select: TASK_ASSIGNEE_SELECT, populate: { path: 'userId', select: 'name avatar' } },
    ]

    let tasks, total
    if (search) {
      ;({ docs: tasks, total } = await searchEncrypted(Task, {
        baseFilter: filter, search, fields: ['title', 'description'],
        page, limit, sort, populate,
      }))
    } else {
      ;[tasks, total] = await Promise.all([
        Task.find(filter).skip(skip).limit(limit).sort(sort)
          .populate(populate[0]).populate(populate[1]),
        Task.countDocuments(filter),
      ])
    }

    const taskIds = tasks.map(t => t._id)
    // A project's name goes only to people who may know it. Customers ask for their own projects' tasks.
    const projects = staff ? await projectMap(session, tasks) : null
    const names = staff ? null : new Map((await Project.find({ _id: { $in: tasks.map(t => t.projectId) } }).select('name').lean()).map(p => [String(p._id), { id: String(p._id), name: p.name }]))
    const [commentCounts, attachmentCounts] = await Promise.all([
      Comment.aggregate([{ $match: { taskId: { $in: taskIds } } }, { $group: { _id: '$taskId', count: { $sum: 1 } } }]),
      Attachment.aggregate([{ $match: { taskId: { $in: taskIds } } }, { $group: { _id: '$taskId', count: { $sum: 1 } } }]),
    ])
    const commentMap    = Object.fromEntries(commentCounts.map(c => [c._id.toString(), c.count]))
    const attachmentMap = Object.fromEntries(attachmentCounts.map(a => [a._id.toString(), a.count]))

    const enriched = tasks.map(t => ({
      ...(session.user.role === 'CLIENT' ? forCustomer(t.toJSON()) : t.toJSON()),
      projectId: (staff ? projects.get(String(t._id)) : names.get(String(t.projectId))) ?? null,
      _count: {
        comments:    commentMap[t._id.toString()]    ?? 0,
        attachments: attachmentMap[t._id.toString()] ?? 0,
      },
    }))

    return NextResponse.json({
      data: enriched,
      meta: { page, limit, total, pages: Math.ceil(total / limit) },
    })
  } catch (err) {
    if (err instanceof TaskError) return NextResponse.json({ error: err.message }, { status: err.status })
    console.error('[GET /api/tasks]', err)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}

// POST /api/tasks — one task for one person, as the phone app sends it. The panel uses POST /api/work.
export const POST = taskRoute('POST /api/tasks', async ({ request, me }) => {
  const { body } = await readInput(request)
  const [task] = await createTasks({ me, body: fromLegacy(body) })
  logActivity({ userId: me.uid, userRole: me.role, action: 'CREATE', entity: 'TASK', entityId: String(task._id), changes: JSON.stringify({ title: task.title }), request })
  const project = (await projectMap(me.session, [task])).get(String(task._id))
  return json({ data: await legacyTask(task, project) }, 201)
})

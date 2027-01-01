export const dynamic = 'force-dynamic'
import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import connectDB from '@/lib/mongodb'
import { Task, Comment, Attachment, Timesheet, Freelancer, Project } from '@/models'
import { canDo } from '@/lib/rbac'
import { canAccessProject } from '@/lib/projectAccess'
import { getMyCompanyIds } from '@/lib/clientAccess'
import { isValidObjectId } from '@/lib/objectId'
import { TASK_ASSIGNEE_SELECT } from '@/lib/taskAccess'
import { json } from '@/lib/mobile/http'
import { TaskError, meOf, taskScope } from '@/lib/tasks/access'
import { readInput, taskRoute } from '@/lib/tasks/http'
import { forCustomer, fromLegacy } from '@/lib/tasks/legacy'
import { legacyTask } from '@/lib/tasks/serialize'
import { createTasks } from '@/lib/tasks/service'

// GET /api/projects/[id]/tasks
export async function GET(request, { params }) {
  try {
    const session = await getServerSession(authOptions)
    if (!session) return NextResponse.json({ error: 'Unauthorised' }, { status: 401 })

    const { role } = session.user
    if (!['SUPER_ADMIN', 'MANAGER', 'EMPLOYEE', 'FREELANCER', 'CLIENT'].includes(role))
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
    if (!isValidObjectId(params.id)) return NextResponse.json({ error: 'Not found' }, { status: 404 })

    await connectDB()

    const { searchParams } = new URL(request.url)
    const status = searchParams.get('status')

    const filter = { projectId: params.id }
    if (status) filter.status = status

    if (['SUPER_ADMIN', 'MANAGER', 'EMPLOYEE'].includes(role)) {
      if (!canDo(session, 'tasks.view') || !(await canAccessProject(session, params.id))) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
      const scope = taskScope(await meOf(session))
      if (scope.$or) filter.$and = [scope]
    } else if (role === 'FREELANCER') {
      const freelancer = await Freelancer.findOne({ userId: session.user.id }).lean()
      if (freelancer) filter.assignedFreelancerId = freelancer._id
      else filter._id = null
    } else if (role === 'CLIENT') {
      // Clients may only see client-visible tasks of their own companies' projects.
      const [project, myCompanyIds] = await Promise.all([
        Project.findById(params.id).select('clientId').lean(),
        getMyCompanyIds(session.user.id),
      ])
      const allowed = project?.clientId && myCompanyIds.some(id => String(id) === String(project.clientId))
      if (!allowed) return NextResponse.json({ error: 'Not found' }, { status: 404 })
      filter.isClientVisible = true
    }

    const tasks = await Task.find(filter)
      .sort({ status: 1, position: 1, createdAt: 1 })
      .populate({ path: 'assignedEmployeeId',   select: TASK_ASSIGNEE_SELECT, populate: { path: 'userId', select: 'id name avatar' } })
      .populate({ path: 'assignedFreelancerId', select: TASK_ASSIGNEE_SELECT, populate: { path: 'userId', select: 'id name avatar' } })

    const taskIds = tasks.map(t => t._id)
    const [commentCounts, attachmentCounts, timesheetCounts] = await Promise.all([
      Comment.aggregate([{ $match: { taskId: { $in: taskIds } } }, { $group: { _id: '$taskId', count: { $sum: 1 } } }]),
      Attachment.aggregate([{ $match: { taskId: { $in: taskIds } } }, { $group: { _id: '$taskId', count: { $sum: 1 } } }]),
      Timesheet.aggregate([{ $match: { taskId: { $in: taskIds } } }, { $group: { _id: '$taskId', count: { $sum: 1 } } }]),
    ])
    const commentMap    = Object.fromEntries(commentCounts.map(c => [c._id.toString(), c.count]))
    const attachmentMap = Object.fromEntries(attachmentCounts.map(a => [a._id.toString(), a.count]))
    const timesheetMap  = Object.fromEntries(timesheetCounts.map(t => [t._id.toString(), t.count]))

    const enriched = tasks.map(t => ({
      ...(role === 'CLIENT' ? forCustomer(t.toJSON()) : t.toJSON()),
      _count: {
        comments:    commentMap[t._id.toString()]    ?? 0,
        attachments: attachmentMap[t._id.toString()] ?? 0,
        timesheets:  timesheetMap[t._id.toString()]  ?? 0,
      },
    }))

    return NextResponse.json({ data: enriched })
  } catch (err) {
    if (err instanceof TaskError) return NextResponse.json({ error: err.message }, { status: err.status })
    console.error('[GET /api/projects/[id]/tasks]', err)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}

// POST /api/projects/[id]/tasks — a task on this project. The project page uses POST /api/work.
export const POST = taskRoute('POST /api/projects/[id]/tasks', async ({ request, me, params }) => {
  const { body } = await readInput(request)
  const [task] = await createTasks({ me, body: fromLegacy({ ...body, projectId: params.id }) })
  return json({ data: { ...await legacyTask(task, null), projectId: params.id } }, 201)
})

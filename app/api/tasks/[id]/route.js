export const dynamic = 'force-dynamic'
import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import connectDB from '@/lib/mongodb'
import { Task, Timesheet, Comment, Attachment, Freelancer } from '@/models'
import { getMyCompanyIds } from '@/lib/clientAccess'
import { isValidObjectId } from '@/lib/objectId'
import { TASK_ASSIGNEE_SELECT, isStaff } from '@/lib/taskAccess'
import { logActivity } from '@/lib/logActivity'
import { TaskError, meOf, openTask, rightsOn } from '@/lib/tasks/access'
import { readInput, taskRoute } from '@/lib/tasks/http'
import { forCustomer, legacyEdit } from '@/lib/tasks/legacy'
import { legacyTask } from '@/lib/tasks/serialize'
import { act, deleteTask } from '@/lib/tasks/service'
import { projectMap } from '@/lib/tasks/share'

const ASSIGNEE_POPULATE = [
  { path: 'assignedEmployeeId',   select: TASK_ASSIGNEE_SELECT, populate: { path: 'userId', select: 'id name avatar' } },
  { path: 'assignedFreelancerId', select: TASK_ASSIGNEE_SELECT, populate: { path: 'userId', select: 'id name avatar' } },
]

// GET /api/tasks/[id]
export async function GET(request, { params }) {
  try {
    const session = await getServerSession(authOptions)
    if (!session) return NextResponse.json({ error: 'Unauthorised' }, { status: 401 })
    if (!['SUPER_ADMIN', 'MANAGER', 'EMPLOYEE', 'FREELANCER', 'CLIENT'].includes(session.user.role))
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
    if (!isValidObjectId(params.id)) return NextResponse.json({ error: 'Task not found' }, { status: 404 })

    await connectDB()

    const task = await Task.findById(params.id)
      .populate({ path: 'projectId', select: 'id name currency clientId' })
      .populate(ASSIGNEE_POPULATE[0])
      .populate(ASSIGNEE_POPULATE[1])

    if (!task) return NextResponse.json({ error: 'Task not found' }, { status: 404 })

    // Enforce visibility by role
    const { role } = session.user
    if (isStaff(session)) {
      if (!rightsOn(await meOf(session), task)) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
    } else if (role === 'FREELANCER') {
      const freelancer = await Freelancer.findOne({ userId: session.user.id }).lean()
      const assignedId = task.assignedFreelancerId?._id ?? task.assignedFreelancerId
      if (!freelancer || assignedId?.toString() !== freelancer._id.toString()) {
        return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
      }
    } else if (role === 'CLIENT') {
      // Must be client-visible AND belong to one of the caller's companies.
      const myCompanyIds = await getMyCompanyIds(session.user.id)
      const projectClientId = task.projectId?.clientId
      const ownsProject = projectClientId && myCompanyIds.some(id => String(id) === String(projectClientId))
      if (!task.isClientVisible || !ownsProject) {
        return NextResponse.json({ error: 'Task not found' }, { status: 404 })
      }
    }

    // Internal comments and timesheets are for staff only.
    const staff = isStaff(session)
    const commentFilter = { taskId: params.id }
    if (!staff) commentFilter.isInternal = { $ne: true }

    const [timesheets, comments, attachments, commentCount, attachmentCount, timesheetCount] = await Promise.all([
      staff
        ? Timesheet.find({ taskId: params.id })
          .sort({ date: -1 })
          .populate({ path: 'employeeId',   select: TASK_ASSIGNEE_SELECT, populate: { path: 'userId', select: 'name avatar' } })
          .populate({ path: 'freelancerId', select: TASK_ASSIGNEE_SELECT, populate: { path: 'userId', select: 'name avatar' } })
        : [],
      Comment.find(commentFilter)
        .sort({ createdAt: 1 })
        .populate({ path: 'authorId', select: 'id name avatar role' }),
      Attachment.find({ taskId: params.id }).sort({ createdAt: -1 }),
      Comment.countDocuments(commentFilter),
      Attachment.countDocuments({ taskId: params.id }),
      staff ? Timesheet.countDocuments({ taskId: params.id }) : 0,
    ])

    const taskJson = task.toJSON()
    if (taskJson.projectId && typeof taskJson.projectId === 'object') delete taskJson.projectId.clientId
    if (staff) taskJson.projectId = (await projectMap(session, [task])).get(String(task._id)) ?? null

    if (role === 'CLIENT') return NextResponse.json({ data: { ...forCustomer(taskJson), comments, attachments, timesheets: [], _count: { comments: commentCount, attachments: attachmentCount, timesheets: 0 } } })

    return NextResponse.json({
      data: {
        ...taskJson,
        timesheets,
        comments,
        attachments,
        _count: { comments: commentCount, attachments: attachmentCount, timesheets: timesheetCount },
      },
    })
  } catch (err) {
    if (err instanceof TaskError) return NextResponse.json({ error: err.message }, { status: err.status })
    console.error('[GET /api/tasks/[id]]', err)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}

// PUT /api/tasks/[id] — { title?, description?, priority?, dueDate?, assignedEmployeeId?, status?, … }
export const PUT = taskRoute('PUT /api/tasks/[id]', async ({ request, me, params }) => {
  const { task, rights } = await openTask(me, params.id)
  const { body } = await readInput(request)
  await legacyEdit({ me, task, rights, body })
  logActivity({ userId: me.uid, userRole: me.role, action: body.status ? 'STATUS_CHANGE' : 'UPDATE', entity: 'TASK', entityId: params.id, changes: JSON.stringify({ title: task.title, status: task.status }), request })
  return reply(me, task)
})

// PATCH /api/tasks/[id] — { action: 'accept' | 'decline', reason? } by whoever it is given to.
export const PATCH = taskRoute('PATCH /api/tasks/[id]', async ({ request, me, params }) => {
  const { task, rights } = await openTask(me, params.id)
  const { body } = await readInput(request)
  if (!['accept', 'decline'].includes(body.action)) throw new TaskError('action must be "accept" or "decline"')
  await act({ me, task, rights, body: { action: body.action, reason: body.reason } })
  return reply(me, task)
})

export const DELETE = taskRoute('DELETE /api/tasks/[id]', async ({ request, me, params }) => {
  const { task, rights } = await openTask(me, params.id, 'remove')
  await deleteTask({ task, rights })
  logActivity({ userId: me.uid, userRole: me.role, action: 'DELETE', entity: 'TASK', entityId: params.id, changes: JSON.stringify({ title: task.title }), request })
  return { success: true }
})

async function reply(me, task) {
  const [comments, attachments] = await Promise.all([Comment.countDocuments({ taskId: task._id }), Attachment.countDocuments({ taskId: task._id })])
  return { data: await legacyTask(task, (await projectMap(me.session, [task])).get(String(task._id)), { comments, attachments }) }
}

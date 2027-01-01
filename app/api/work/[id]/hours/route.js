export const dynamic = 'force-dynamic'
import { Task, Timesheet } from '@/models'
import { taskRoute, readInput } from '@/lib/tasks/http'
import { TaskError, openTask } from '@/lib/tasks/access'
import { taskView } from '@/lib/tasks/serialize'
import { parseDhakaDay } from '@/lib/dhakaTime'
import { isValidObjectId } from '@/lib/objectId'

const total = async (taskId) => {
  const rows = await Timesheet.find({ taskId }).select('hours').lean()
  await Task.updateOne({ _id: taskId }, { $set: { actualHours: rows.reduce((n, r) => n + r.hours, 0) } })
}

// POST /api/work/[id]/hours — { hours, date, description? }: time the person doing the task spent on it
export const POST = taskRoute('POST /api/work/[id]/hours', async ({ request, me, params }) => {
  const { task } = await openTask(me, params.id, 'assignee')
  const { body } = await readInput(request)
  const hours = Number(body.hours), day = parseDhakaDay(body.date)
  if (!(hours > 0 && hours <= 24)) throw new TaskError('Hours must be between 0 and 24', 422, 'hours')
  if (!day || day.start > new Date()) throw new TaskError('Pick the day you worked', 422, 'date')
  await Timesheet.create({ taskId: task._id, employeeId: me.employeeId, hours: Math.round(hours * 100) / 100, description: String(body.description ?? '').trim().slice(0, 500) || null, date: day.start })
  await total(task._id)
  return { data: await taskView(me, task) }
})

// DELETE ?entry= — take back an entry of one's own
export const DELETE = taskRoute('DELETE /api/work/[id]/hours', async ({ request, me, params }) => {
  const { task } = await openTask(me, params.id, 'assignee')
  const entry = new URL(request.url).searchParams.get('entry')
  const gone = isValidObjectId(entry) && await Timesheet.findOneAndDelete({ _id: entry, taskId: task._id, employeeId: me.employeeId })
  if (!gone) throw new TaskError('That entry was not found', 404)
  await total(task._id)
  return { data: await taskView(me, task) }
})

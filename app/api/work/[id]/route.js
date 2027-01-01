export const dynamic = 'force-dynamic'
import { taskRoute, readInput } from '@/lib/tasks/http'
import { openTask } from '@/lib/tasks/access'
import { act, deleteTask, editTask } from '@/lib/tasks/service'
import { taskView } from '@/lib/tasks/serialize'
import { logActivity } from '@/lib/logActivity'

const note = (me, request, task, action, changes) => logActivity({ userId: me.uid, userRole: me.role, action, entity: 'TASK', entityId: String(task._id), changes: JSON.stringify({ title: task.title, ...changes }), request })

export const GET = taskRoute('GET /api/work/[id]', async ({ me, params }) => ({ data: await taskView(me, (await openTask(me, params.id)).task) }))

// PATCH — change the task itself (its giver or a manager).
export const PATCH = taskRoute('PATCH /api/work/[id]', async ({ request, me, params }) => {
  const { task, rights } = await openTask(me, params.id, 'manage')
  const { body, files } = await readInput(request)
  await editTask({ me, task, rights, body, files })
  note(me, request, task, 'UPDATE', { fields: Object.keys(body) })
  return { data: await taskView(me, task) }
})

// POST — { action: accept | decline | start | pause | check | submit | withdraw | askTime |
//          answerTime | review | rate | finish | cancel | reopen, … } (lib/tasks/service.js)
export const POST = taskRoute('POST /api/work/[id]', async ({ request, me, params }) => {
  const { task, rights } = await openTask(me, params.id)
  const { body, files } = await readInput(request)
  const was = task.status
  await act({ me, task, rights, body: { ...body, loose: false }, files })
  if (task.status !== was) note(me, request, task, 'STATUS_CHANGE', { status: task.status })
  return { data: await taskView(me, task) }
})

export const DELETE = taskRoute('DELETE /api/work/[id]', async ({ request, me, params }) => {
  const { task, rights } = await openTask(me, params.id, 'remove')
  await deleteTask({ task, rights })
  note(me, request, task, 'DELETE', {})
  return { ok: true }
})

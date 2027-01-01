export const dynamic = 'force-dynamic'
import { TaskError, openTask } from '@/lib/tasks/access'
import { readInput, taskRoute } from '@/lib/tasks/http'
import { legacyEdit } from '@/lib/tasks/legacy'
import { legacyTask } from '@/lib/tasks/serialize'
import { deleteTask } from '@/lib/tasks/service'

async function load(me, params, need) {
  const ctx = await openTask(me, params.taskId, need)
  if (String(ctx.task.projectId) !== params.id) throw new TaskError('Task not found', 404)
  return ctx
}

// PUT /api/projects/:id/tasks/:taskId
export const PUT = taskRoute('PUT /api/projects/[id]/tasks/[taskId]', async ({ request, me, params }) => {
  const { task, rights } = await load(me, params)
  await legacyEdit({ me, task, rights, body: (await readInput(request)).body })
  return { data: { ...await legacyTask(task, null), projectId: params.id } }
})

// DELETE /api/projects/:id/tasks/:taskId
export const DELETE = taskRoute('DELETE /api/projects/[id]/tasks/[taskId]', async ({ me, params }) => {
  await deleteTask(await load(me, params, 'remove'))
  return { success: true }
})

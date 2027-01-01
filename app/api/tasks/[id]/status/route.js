export const dynamic = 'force-dynamic'
import { Attachment, Comment } from '@/models'
import { logActivity } from '@/lib/logActivity'
import { openTask } from '@/lib/tasks/access'
import { readInput, taskRoute } from '@/lib/tasks/http'
import { legacyTask } from '@/lib/tasks/serialize'
import { moveTo } from '@/lib/tasks/service'
import { projectMap } from '@/lib/tasks/share'

// PATCH /api/tasks/[id]/status — { status }. Done, from the person doing it, hands it in to be checked.
export const PATCH = taskRoute('PATCH /api/tasks/[id]/status', async ({ request, me, params }) => {
  const { task, rights } = await openTask(me, params.id)
  const { body } = await readInput(request)
  await moveTo({ me, task, rights, status: body.status })
  logActivity({ userId: me.uid, userRole: me.role, action: 'STATUS_CHANGE', entity: 'TASK', entityId: params.id, changes: JSON.stringify({ title: task.title, status: task.status }), request })
  const [comments, attachments] = await Promise.all([Comment.countDocuments({ taskId: task._id }), Attachment.countDocuments({ taskId: task._id })])
  return { data: await legacyTask(task, (await projectMap(me.session, [task])).get(String(task._id)), { comments, attachments }) }
})

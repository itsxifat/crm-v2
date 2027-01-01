export const dynamic = 'force-dynamic'
import { Comment } from '@/models'
import { taskRoute, readInput } from '@/lib/tasks/http'
import { TaskError, openTask } from '@/lib/tasks/access'
import { LIMITS } from '@/lib/tasks/constants'
import { taskView } from '@/lib/tasks/serialize'
import { taskCommented } from '@/lib/mobile/events'

// POST /api/work/[id]/comments — { content }
export const POST = taskRoute('POST /api/work/[id]/comments', async ({ request, me, params }) => {
  const { task } = await openTask(me, params.id)
  const content = String((await readInput(request)).body.content ?? '').trim()
  if (!content) throw new TaskError('The comment is empty')
  if (content.length > LIMITS.note) throw new TaskError('The comment is too long')
  await Comment.create({ content, taskId: task._id, authorId: me.uid, isInternal: true })
  taskCommented(task, content, me.session)
  return { data: await taskView(me, task) }
})

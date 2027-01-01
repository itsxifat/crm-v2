export const dynamic = 'force-dynamic'
import { isValidObjectId } from '@/lib/objectId'
import { taskRoute } from '@/lib/tasks/http'
import { TaskError } from '@/lib/tasks/access'
import { shareable } from '@/lib/tasks/share'

// GET /api/work/projects/[id] — what of this project can go with a task, with its values
export const GET = taskRoute('GET /api/work/projects/[id]', async ({ me, params }) => {
  if (!isValidObjectId(params.id)) throw new TaskError('That project was not found', 404)
  return { data: await shareable(me.session, params.id) }
})

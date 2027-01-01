export const dynamic = 'force-dynamic'
import { isValidObjectId } from '@/lib/objectId'
import { taskRoute } from '@/lib/tasks/http'
import { TaskError } from '@/lib/tasks/access'
import { personPerformance } from '@/lib/tasks/performance'

// GET /api/work/performance/[employeeId | me]?startDate=&endDate= — one employee; everyone may see their own
export const GET = taskRoute('GET /api/work/performance/[id]', async ({ request, me, params }) => {
  const id = params.id === 'me' ? me.employeeId : params.id
  if (!id) throw new TaskError('You are not on the employee list, so there is no score for you', 404)
  if (id !== me.employeeId && !me.canSeePerformance) throw new TaskError('You can only see your own performance', 403)
  if (!isValidObjectId(id)) throw new TaskError('Employee not found', 404)
  return { data: await personPerformance(me.session, id, new URL(request.url).searchParams), mine: id === me.employeeId }
})

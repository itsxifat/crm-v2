export const dynamic = 'force-dynamic'
import { taskRoute, readInput } from '@/lib/tasks/http'
import { TaskError } from '@/lib/tasks/access'
import { teamPerformance } from '@/lib/tasks/performance'
import { cleanWeights } from '@/lib/tasks/score'
import { getRules, saveFrom, saveWeights } from '@/lib/tasks/weights'
import { parseDhakaDay } from '@/lib/dhakaTime'
import { logActivity } from '@/lib/logActivity'

// GET /api/work/performance?startDate=&endDate= — every employee's result
export const GET = taskRoute('GET /api/work/performance', async ({ request, me }) => {
  if (!me.canSeePerformance) throw new TaskError('You can\'t see everyone\'s performance', 403)
  return { ...await teamPerformance(new URL(request.url).searchParams), can: { weights: me.role === 'SUPER_ADMIN' } }
})

// PUT { weights: { quality, deadline, first }, from? } — how much each part counts, and the first
// day whose work counts ('YYYY-MM-DD', null for all of it). Super Admin.
export const PUT = taskRoute('PUT /api/work/performance', async ({ request, me }) => {
  if (me.role !== 'SUPER_ADMIN') throw new TaskError('Only a Super Admin can change how the score is made', 403)
  const { body } = await readInput(request), weights = cleanWeights(body.weights)
  if (!weights) throw new TaskError('The three parts must add up to 100')
  if (body.from && !parseDhakaDay(body.from)) throw new TaskError('That start is not a date', 422, 'from')
  await saveWeights(weights)
  if (body.from !== undefined) await saveFrom(body.from || null)
  const { from } = await getRules()
  logActivity({ userId: me.uid, userRole: me.role, action: 'UPDATE', entity: 'SETTING', entityId: 'task_score_weights', changes: JSON.stringify({ ...weights, from }), request })
  return { weights, from }
})

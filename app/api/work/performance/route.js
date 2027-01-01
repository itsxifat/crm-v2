export const dynamic = 'force-dynamic'
import { taskRoute, readInput } from '@/lib/tasks/http'
import { TaskError } from '@/lib/tasks/access'
import { teamPerformance } from '@/lib/tasks/performance'
import { cleanWeights } from '@/lib/tasks/score'
import { saveWeights } from '@/lib/tasks/weights'
import { logActivity } from '@/lib/logActivity'

// GET /api/work/performance?startDate=&endDate= — every employee's result
export const GET = taskRoute('GET /api/work/performance', async ({ request, me }) => {
  if (!me.canSeePerformance) throw new TaskError('You can\'t see everyone\'s performance', 403)
  return { ...await teamPerformance(new URL(request.url).searchParams), can: { weights: me.role === 'SUPER_ADMIN' } }
})

// PUT { weights: { quality, deadline, first } } — how much each part counts (Super Admin)
export const PUT = taskRoute('PUT /api/work/performance', async ({ request, me }) => {
  if (me.role !== 'SUPER_ADMIN') throw new TaskError('Only a Super Admin can change how the score is made', 403)
  const weights = cleanWeights((await readInput(request)).body.weights)
  if (!weights) throw new TaskError('The three parts must add up to 100')
  await saveWeights(weights)
  logActivity({ userId: me.uid, userRole: me.role, action: 'UPDATE', entity: 'SETTING', entityId: 'task_score_weights', changes: JSON.stringify(weights), request })
  return { weights }
})

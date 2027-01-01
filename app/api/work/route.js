export const dynamic = 'force-dynamic'
import { taskRoute, readInput } from '@/lib/tasks/http'
import { listWork } from '@/lib/tasks/query'
import { createTasks } from '@/lib/tasks/service'
import { logActivity } from '@/lib/logActivity'

// GET /api/work — tasks and ticket work in one list. ?view=mine|given|all &tab=TODO|LATE|CHECK|DONE|ALL
// &search= &person= &project= &kind=TASK|TICKET &priority= &startDate= &endDate= (deadline) &sort= &page=
export const GET = taskRoute('GET /api/work', ({ request, me }) => listWork(me, new URL(request.url).searchParams))

// POST /api/work — a new task for each person in `people` (employee ids). JSON, or a form with files.
export const POST = taskRoute('POST /api/work', async ({ request, me }) => {
  const { body, files } = await readInput(request)
  const tasks = await createTasks({ me, body, files })
  logActivity({ userId: me.uid, userRole: me.role, action: 'CREATE', entity: 'TASK', entityId: String(tasks[0]._id), changes: JSON.stringify({ title: tasks[0].title, people: tasks.length }), request })
  return { data: tasks.map(t => ({ id: String(t._id) })) }
})

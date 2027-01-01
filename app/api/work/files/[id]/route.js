export const dynamic = 'force-dynamic'
import { Task } from '@/models'
import { isValidObjectId } from '@/lib/objectId'
import { taskRoute } from '@/lib/tasks/http'
import { TaskError, openTask } from '@/lib/tasks/access'
import { read } from '@/lib/tasks/files'
import { fileHeaders } from '@/lib/support/files'

// GET /api/work/files/[id] — a file on a task, for whoever may open the task. ?download=1 saves it.
export const GET = taskRoute('GET /api/work/files/[id]', async ({ request, me, params }) => {
  const gone = new TaskError('File not found', 404)
  const hit = isValidObjectId(params.id) ? await Task.findOne({ $or: [{ 'files._id': params.id }, { 'submissions.files._id': params.id }] }).select('_id').lean() : null
  if (!hit) throw gone
  const { task } = await openTask(me, hit._id)
  const file = [...task.files, ...task.submissions.flatMap(s => [...s.files])].find(f => String(f._id) === params.id)
  const bytes = file && await read(file.key)
  if (!bytes) throw gone
  const headers = fileHeaders(file)
  if (new URL(request.url).searchParams.get('download') === '1') headers['Content-Disposition'] = headers['Content-Disposition'].replace(/^inline/, 'attachment')
  return new Response(bytes, { headers: { ...headers, 'Content-Length': String(bytes.length) } })
})

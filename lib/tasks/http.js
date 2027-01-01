/** lib/tasks/http.js — the wrapper of the task API routes. */
import { route, json, fail } from '@/lib/mobile/http'
import { TaskError, meOf } from './access'
import { filesOf } from '@/lib/support/files'

/** `handler({ request, me, params })` returns the JSON body, or a Response. TaskErrors become their status. */
export const taskRoute = (tag, handler) => route(tag, async (ctx) => {
  try {
    const out = await handler({ ...ctx, me: await meOf(ctx.session) })
    return out instanceof Response ? out : json(out)
  } catch (err) {
    if (err instanceof TaskError) return fail(err.message, err.status, err.field ? { field: err.field } : {})
    throw err
  }
})

/** JSON, or a form with the JSON in `data` and files → { body, files }. */
export async function readInput(request) {
  const bad = new TaskError('That could not be read. Try again')
  if (!(request.headers.get('content-type') ?? '').startsWith('multipart/form-data')) {
    const body = await request.json().catch(() => null)
    if (!body || typeof body !== 'object' || Array.isArray(body)) throw bad
    return { body, files: [] }
  }
  let form, body
  try { form = await request.formData(); body = JSON.parse(String(form.get('data') ?? '{}')) } catch { throw bad }
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw bad
  const { files, error } = filesOf(form)
  if (error) throw new TaskError(error, 422, 'files')
  return { body, files }
}

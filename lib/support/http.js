/** lib/support/http.js — the wrapper of the ticket API routes. */
import { route, json, fail } from '@/lib/mobile/http'
import { TicketError } from './access'

/** `handler({ request, session, params })` returns the JSON body, or a Response. TicketErrors become their status. */
export const ticketRoute = (tag, handler) => route(tag, async (ctx) => {
  try {
    const out = await handler(ctx)
    return out instanceof Response ? out : json(out)
  } catch (err) {
    if (err instanceof TicketError) return fail(err.message, err.status)
    throw err
  }
})

/** A submitted form (fields + files); 422 when it is not one. */
export async function readForm(request) {
  try { return await request.formData() } catch { throw new TicketError('The files could not be read. Try again', 422) }
}

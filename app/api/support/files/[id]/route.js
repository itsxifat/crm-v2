export const dynamic = 'force-dynamic'
import { TicketMessage } from '@/models'
import { isValidObjectId } from '@/lib/objectId'
import { ticketRoute } from '@/lib/support/http'
import { TicketError, openClientTicket, openTicket } from '@/lib/support/access'
import { fileHeaders, readStored } from '@/lib/support/files'

// GET /api/support/files/[id] — a file from a ticket, for whoever may read its message.
// ?download=1 saves it instead of showing it.
export const GET = ticketRoute('GET /api/support/files/[id]', async ({ request, session, params }) => {
  const message = isValidObjectId(params.id) ? await TicketMessage.findOne({ 'files._id': params.id }).lean() : null
  const gone = new TicketError('File not found', 404)
  if (!message) throw gone
  if (session.user.role === 'CLIENT') {
    if (message.kind !== 'MESSAGE') throw gone            // the team's notes stay with the team
    await openClientTicket(session, message.ticketId)
  } else await openTicket(session, message.ticketId)

  const file  = message.files.find(f => String(f._id) === params.id)
  const bytes = await readStored(file.key)
  if (!bytes) throw gone
  const headers = fileHeaders(file)
  if (new URL(request.url).searchParams.get('download') === '1') headers['Content-Disposition'] = headers['Content-Disposition'].replace(/^inline/, 'attachment')
  return new Response(bytes, { headers: { ...headers, 'Content-Length': String(bytes.length) } })
})

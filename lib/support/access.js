/**
 * lib/support/access.js — SERVER-ONLY: who may do what on a support ticket.
 *
 *   customer    any active member of the company the ticket belongs to (their own API,
 *               /api/client/tickets): reads the messages, replies, marks it resolved
 *   manage      support.manage, or the manager of the ticket's project: everything
 *   on it       an employee, freelancer, agency or supplier added to the ticket: reads the
 *               whole conversation with its notes, replies, does their own work
 *   see         support.view, or staff on the project's team: reads only
 *
 * Employees on the ticket may also set its status. People outside the company never get
 * the customer's contact details (serialize.js leaves them out).
 */
import { Project, SupportTicket } from '@/models'
import { canDo } from '@/lib/rbac'
import { isValidObjectId } from '@/lib/objectId'
import { isOnProjectTeam } from '@/lib/projectAccess'
import { getMyCompanyIds } from '@/lib/clientAccess'

const STAFF = ['SUPER_ADMIN', 'MANAGER', 'EMPLOYEE']
const PARTNERS = ['FREELANCER', 'VENDOR']      // agencies sign in as FREELANCER

export class TicketError extends Error {
  constructor(message, status = 422) { super(message); this.status = status }
}

export const isStaff   = (session) => STAFF.includes(session?.user?.role)
export const isPartner = (session) => PARTNERS.includes(session?.user?.role)

/** Mongo filter for the tickets this staff member or partner may open. */
export async function ticketScope(session) {
  const uid = session.user.id
  if (isStaff(session) && (canDo(session, 'support.view') || canDo(session, 'support.manage'))) return {}
  const or = [{ 'people.userId': uid }]
  if (isStaff(session)) {
    const projects = await Project.find({ $or: [{ projectManagerId: uid }, { teamMembers: uid }] }).distinct('_id')
    if (projects.length) or.push({ projectId: { $in: projects } })
  }
  return { $or: or }
}

/** What this person may do on a loaded ticket, or null when they may not see it. */
export async function rightsOn(session, ticket) {
  const uid = String(session.user.id)
  const person = ticket.people.find(p => String(p.userId) === uid) ?? null
  if (isPartner(session)) return person ? { person, staff: false, manage: false, reply: true, status: false } : null
  if (!isStaff(session)) return null
  const project = ticket.projectId ? await Project.findById(ticket.projectId._id ?? ticket.projectId).select('projectManagerId teamMembers').lean() : null
  const manage = canDo(session, 'support.manage') || String(project?.projectManagerId ?? '') === uid
  if (!manage && !person && !canDo(session, 'support.view') && !isOnProjectTeam(project, uid)) return null
  return { person, staff: true, manage, reply: manage || !!person, status: manage || !!person }
}

/** Load a ticket for staff or a partner with their rights; throws 404 when it is not theirs to see. */
export async function openTicket(session, ticketId, need) {
  const ticket = isValidObjectId(ticketId) ? await SupportTicket.findById(ticketId) : null
  const rights = ticket && await rightsOn(session, ticket)
  if (!rights) throw new TicketError('Ticket not found', 404)
  if (need && !rights[need]) throw new TicketError(need === 'reply' ? 'You can read this ticket but not reply to it. Ask its manager to add you' : 'You can\'t change this ticket', 403)
  return { ticket, rights }
}

/** Load a ticket for a customer: any of their companies, whichever one is active. */
export async function openClientTicket(session, ticketId) {
  if (session?.user?.role !== 'CLIENT') throw new TicketError('Unauthorised', 401)
  const ticket = isValidObjectId(ticketId) ? await SupportTicket.findById(ticketId) : null
  const mine = ticket ? await getMyCompanyIds(session.user.id) : []
  if (!ticket || !mine.some(c => String(c) === String(ticket.clientId))) throw new TicketError('Ticket not found', 404)
  return ticket
}

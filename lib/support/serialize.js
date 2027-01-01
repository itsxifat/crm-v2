/** lib/support/serialize.js — SERVER-ONLY: what each side is shown of a ticket. */
import { Client, CompanyMembership, TicketMessage, TicketTask, User } from '@/models'
import { canDo } from '@/lib/rbac'
import { maskEmail, maskPhone } from '@/lib/pii'
import { clientHref } from '@/lib/products/catalog'
import { aboutNames } from './service'

const str = (v) => String(v ?? '')
const files = (m) => m.files.map(f => ({ id: str(f._id), name: f.name, size: f.size, type: f.type }))
const seenAt = (t, uid) => t.seen?.find(s => str(s.userId) === str(uid))?.at ?? null

const common = (t, about) => ({
  id: str(t._id), number: t.number, subject: t.subject, status: t.status, urgency: t.urgency, about: about(t),
  createdAt: t.createdAt, lastMessageAt: t.lastMessageAt, resolvedAt: t.resolvedAt ?? null,
})

// ── The customer's side: messages only, no notes, no list of who works on it ─────────

export async function clientRows(tickets, session) {
  const about = await aboutNames(tickets)
  return tickets.map(t => {
    const seen = seenAt(t, session.user.id)
    return { ...common(t, about), unread: t.lastBy === 'TEAM' && (!seen || seen < t.lastMessageAt) }
  })
}

export async function clientTicket(ticket, session) {
  const [[row], messages, opener] = await Promise.all([
    clientRows([ticket], session),
    TicketMessage.find({ ticketId: ticket._id, kind: 'MESSAGE' }).sort({ createdAt: 1, _id: 1 }).lean(),
    User.findById(ticket.openedBy).select('name').lean(),
  ])
  return {
    ...row, openedBy: opener?.name ?? null,
    messages: messages.map(m => ({
      id: str(m._id), body: m.body, files: files(m), createdAt: m.createdAt, name: m.authorName,
      mine: str(m.authorId) === str(session.user.id), team: m.side === 'TEAM',
    })),
  }
}

// ── The team's side ──────────────────────────────────────────────────────────

const clientName = (c, owner) => c?.company || c?.contactPerson || owner?.name || c?.clientCode || 'Customer'

export async function teamRows(tickets, session) {
  const ids = tickets.map(t => t._id)
  const [about, clients, tasks] = await Promise.all([
    aboutNames(tickets),
    Client.find({ _id: { $in: tickets.map(t => t.clientId) } }).select('company contactPerson clientCode').lean(),
    TicketTask.find({ ticketId: { $in: ids } }).select('ticketId userId status dueDate').lean(),
  ])
  const byId = new Map(clients.map(c => [str(c._id), c]))
  const uid = str(session.user.id), now = new Date()
  return tickets.map(t => {
    const mine = tasks.filter(k => str(k.ticketId) === str(t._id))
    const seen = seenAt(t, uid)
    const last = t.lastNoteAt && t.lastNoteAt > t.lastMessageAt ? t.lastNoteAt : t.lastMessageAt
    return {
      ...common(t, about), client: { id: str(t.clientId), name: clientName(byId.get(str(t.clientId))) },
      people: t.people.map(p => ({ userId: str(p.userId), name: p.name, kind: p.kind })),
      work: { total: mine.length, done: mine.filter(k => k.status === 'DONE').length, late: mine.some(k => k.status !== 'DONE' && k.dueDate && k.dueDate < now), yours: mine.filter(k => str(k.userId) === uid && k.status !== 'DONE').length },
      unread: !seen || seen < last,
      needsAnswer: t.lastBy === 'CLIENT' && t.status !== 'RESOLVED',
    }
  })
}

/** How staff reach the customer. Masked without pii.contact.view, like everywhere else. */
async function contactOf(ticket, client, session) {
  const [opener, member] = await Promise.all([
    User.findById(ticket.openedBy).select('name email phone').lean(),
    CompanyMembership.findOne({ userId: ticket.openedBy, clientId: ticket.clientId, status: 'ACTIVE' }).select('role').lean(),
  ])
  const open  = canDo(session, 'pii.contact.view')
  const email = opener?.email && !/\.invalid$/i.test(opener.email) ? opener.email : null
  const own   = str(client?.userId) === str(ticket.openedBy)
  return {
    name: opener?.name ?? 'Deleted account', active: !!member,
    email: email && (open ? email : maskEmail(email)), phone: opener?.phone ? (open ? opener.phone : maskPhone(opener.phone)) : null,
    // The number is dialled by the server, so calling works where it is shown masked.
    call: opener?.phone ? { type: 'ticket', id: str(ticket._id), field: 'phone' } : null,
    companyPhone: client?.companyPhone && client.companyPhone !== opener?.phone ? (open ? client.companyPhone : maskPhone(client.companyPhone)) : null,
    companyCall: client?.companyPhone && canDo(session, 'sales.customers.view') ? { type: 'client', id: str(client._id), field: 'companyPhone' } : null,
    composeTo: open ? email : null,
    href: canDo(session, 'sales.customers.view') && client ? clientHref(client) : null, owner: own,
  }
}

export async function teamTicket(ticket, rights, session) {
  const uid = str(session.user.id)
  const [about, client, messages, tasks] = await Promise.all([
    aboutNames([ticket]),
    Client.findById(ticket.clientId).select('company contactPerson clientCode userId companyPhone kind envoId ncomId').lean(),
    TicketMessage.find({ ticketId: ticket._id }).sort({ createdAt: 1, _id: 1 }).lean(),
    TicketTask.find({ ticketId: ticket._id }).sort({ createdAt: 1, _id: 1 }).lean(),
  ])
  const users = await User.find({ _id: { $in: ticket.people.map(p => p.userId) } }).select('avatar isActive lastLogin').lean()
  const user  = new Map(users.map(u => [str(u._id), u]))
  // Agencies and suppliers sign in as a person: the team also sees which firm that is.
  const firm  = new Map(ticket.people.filter(p => p.kind === 'AGENCY' || p.kind === 'VENDOR').map(p => [str(p.userId), p.name]))
  return {
    ...common(ticket, about),
    client:  { id: str(ticket.clientId), name: clientName(client), code: client?.clientCode ?? null },
    contact: rights.staff ? await contactOf(ticket, client, session) : null,
    firstReplyAt: ticket.firstReplyAt ?? null,
    people: ticket.people.map(p => {
      const u = user.get(str(p.userId))
      return { userId: str(p.userId), name: p.name, kind: p.kind, avatar: u?.avatar ?? null, active: u?.isActive ?? false, joined: !!u?.lastLogin, me: str(p.userId) === uid, seenAt: seenAt(ticket, p.userId) }
    }),
    tasks: tasks.map(k => ({ id: str(k._id), userId: str(k.userId), title: k.title, status: k.status, dueDate: k.dueDate ?? null, doneAt: k.doneAt ?? null })),
    can: { manage: rights.manage, reply: rights.reply, status: rights.status, staff: rights.staff },
    messages: messages.map(m => ({
      id: str(m._id), kind: m.kind, body: m.body, files: files(m), createdAt: m.createdAt, name: m.authorName, authorKind: m.authorKind, firm: firm.get(str(m.authorId)) ?? null,
      mine: str(m.authorId) === uid, team: m.side === 'TEAM',
      email: rights.staff && m.email ? { state: m.email.state, error: m.email.error ?? null, at: m.email.at, people: m.email.to?.length ?? 0 } : null,
    })),
  }
}

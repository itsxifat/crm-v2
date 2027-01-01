/**
 * lib/support/service.js — SERVER-ONLY: everything that happens to a support ticket.
 * The API routes check who is asking (access.js), then call these.
 */
import { Client, CompanyMembership, Project, SupportTicket, TicketMessage, TicketTask, User } from '@/models'
import { createNotification } from '@/lib/createNotification'
import { staffWith } from '@/lib/mobile/audience'
import { isValidObjectId } from '@/lib/objectId'
import { dhakaDayKey, parseDhakaDay } from '@/lib/dhakaTime'
import { sendTicketAssignedEmail, sendTicketNewsEmail, sendTicketReplyEmail } from '@/lib/mailer'
import { LIMITS, PANEL, STATUS, STATUSES, TASK, TASK_STATUSES, URGENCIES, URGENCY } from './constants'
import { TicketError } from './access'
import { dropFiles, storeFiles } from './files'
import { productName, productsOf, allProducts } from './products'
import { resolvePeople } from './people'

const STAFF = ['SUPER_ADMIN', 'MANAGER', 'EMPLOYEE']
const str    = (v) => String(v ?? '')
const clip   = (s, n = 140) => { const t = str(s).replace(/\s+/g, ' ').trim(); return t.length > n ? `${t.slice(0, n - 1)}…` : t }
const quietly = (label, job) => { Promise.resolve().then(job).catch(err => console.error(`[support] ${label}`, err?.message || err)) }
// Product accounts carry made-up addresses (…@customers.envo.invalid) nobody reads.
const mailable = (email) => !!email && !/\.invalid$/i.test(email)

function textOf(value, { max, what, required = true }) {
  const t = str(value).replace(/\r\n/g, '\n').replace(/\u0000/g, '').trim()
  if (required && !t) throw new TicketError(`${what} is empty`)
  if (t.length > max) throw new TicketError(`${what} is too long (up to ${max.toLocaleString('en')} characters)`)
  return t
}

// ── Who hears about it ───────────────────────────────────────────────────────

/** Active staff who look after this ticket: the project's manager and everyone with support.manage. */
async function managersOf(ticket) {
  const project = ticket.projectId ? await Project.findById(ticket.projectId).select('projectManagerId').lean() : null
  const ids = new Set(await staffWith('support.manage'))
  if (project?.projectManagerId) ids.add(str(project.projectManagerId))
  return [...ids]
}

/** The people on the ticket; its managers too while none of our own staff is on it. */
async function teamOf(ticket) {
  const ids = ticket.people.map(p => str(p.userId))
  return ticket.people.some(p => p.kind === 'EMPLOYEE') ? ids : [...new Set([...ids, ...await managersOf(ticket)])]
}

/** The customer's people in this conversation: whoever opened it or wrote in it and still has access. */
async function customersOf(ticket) {
  const wrote = await TicketMessage.distinct('authorId', { ticketId: ticket._id, side: 'CLIENT' })
  const ids = [...new Set([str(ticket.openedBy), ...wrote.filter(Boolean).map(str)])]
  const members = await CompanyMembership.find({ clientId: ticket.clientId, status: 'ACTIVE' }).select('userId').lean()
  const allowed = new Set(members.map(m => str(m.userId)))
  const still = ids.filter(i => allowed.has(i))
  return User.find({ _id: { $in: still.length ? still : [...allowed] }, isActive: true }).select('name email').lean()
}

/** Bell and phone, each with the link of the panel that person uses. */
async function tell(ticket, userIds, { title, message, actorId }) {
  const kindOf = new Map(ticket.people.map(p => [str(p.userId), p.kind]))
  const byLink = new Map()
  for (const u of new Set(userIds.map(str))) {
    if (!u || u === str(actorId)) continue
    const link = `${PANEL[kindOf.get(u) ?? 'EMPLOYEE']}/${ticket._id}`
    byLink.set(link, [...(byLink.get(link) ?? []), u])
  }
  for (const [link, userId] of byLink) await createNotification({ userId, title, message, type: 'SUPPORT', link })
}

/**
 * Freelancers, agencies and suppliers are not in the CRM all day: email them too, once,
 * until they have opened the ticket again.
 */
async function mailPartners(ticket, { actorId, by, text }) {
  for (const p of ticket.people) {
    if (p.kind === 'EMPLOYEE' || str(p.userId) === str(actorId)) continue
    const seen = ticket.seen.find(s => str(s.userId) === str(p.userId))?.at
    if (p.mailedAt && !(seen && seen > p.mailedAt)) continue
    // Claimed first, so two messages at once send one email.
    const claimed = await SupportTicket.updateOne(
      { _id: ticket._id, people: { $elemMatch: { userId: p.userId, mailedAt: p.mailedAt ?? null } } },
      { $set: { 'people.$.mailedAt': new Date() } }, { timestamps: false })
    if (!claimed.modifiedCount) continue
    const user = await User.findOne({ _id: p.userId, isActive: true }).select('name email').lean()
    if (mailable(user?.email)) await sendTicketNewsEmail({ to: user.email, name: user.name, ticket, by, text, path: `${PANEL[p.kind]}/${ticket._id}` }).catch(err => console.error('[support] partner email', ticket.number, err.message))
  }
}

/** Email one reply to the customer and keep on the message how it went. */
export async function emailReply(ticket, message) {
  const to = (await customersOf(ticket)).filter(u => mailable(u.email))
  if (!to.length) {
    await TicketMessage.updateOne({ _id: message._id }, { $set: { email: { state: 'FAILED', to: [], error: 'The customer has no email address', at: new Date() } } })
    return
  }
  await TicketMessage.updateOne({ _id: message._id }, { $set: { email: { state: 'SENDING', to: to.map(u => u.email), at: new Date() } } })
  const results = await Promise.allSettled(to.map(u => sendTicketReplyEmail({ to: u.email, name: u.name, ticket, by: message.authorName, body: message.body, files: message.files.map(f => f.name) })))
  const failed = results.filter(r => r.status === 'rejected')
  for (const f of failed) console.error('[support] reply email', ticket.number, f.reason?.message)
  await TicketMessage.updateOne({ _id: message._id }, { $set: {
    'email.state': failed.length === results.length ? 'FAILED' : 'SENT', 'email.at': new Date(),
    'email.error': failed.length ? `${failed.length} of ${results.length} could not be sent` : null,
  } })
}

// ── Tickets ──────────────────────────────────────────────────────────────────

/** A customer opens a ticket. `about` is '', 'project:<id>' or 'product:<id>'. */
export async function createTicket({ session, clientId, about, subject, urgency, body, files }) {
  const values = {
    subject: textOf(subject, { max: LIMITS.subject, what: 'The subject' }).replace(/\s+/g, ' '),
    body:    textOf(body, { max: LIMITS.body, what: 'The description' }),
  }
  if (!URGENCIES.includes(urgency)) throw new TicketError('Choose how urgent it is')

  const [, kind, ref] = /^(project|product):(.+)$/.exec(str(about)) ?? []
  let project = null, productId = null
  if (kind === 'project') {
    project = isValidObjectId(ref) ? await Project.findOne({ _id: ref, clientId }).select('name projectManagerId').lean() : null
    if (!project) throw new TicketError('That project was not found')
  } else if (kind === 'product') {
    if (!(await productsOf(clientId)).some(p => p.id === ref)) throw new TicketError('That product is not on your account')
    productId = ref
  } else if (str(about)) throw new TicketError('Choose what the ticket is about')

  const people = []
  if (project?.projectManagerId) {
    const pm = await User.findOne({ _id: project.projectManagerId, role: { $in: STAFF }, isActive: true }).select('name').lean()
    if (pm) people.push({ userId: pm._id, kind: 'EMPLOYEE', name: pm.name })
  }

  const stored = await storeFiles(files)
  let ticket
  try {
    const now = new Date()
    ticket = await SupportTicket.create({
      clientId, projectId: project?._id ?? null, productId, openedBy: session.user.id, subject: values.subject, urgency, people,
      lastMessageAt: now, lastBy: 'CLIENT', seen: [{ userId: session.user.id, at: now }],
    })
    await TicketMessage.create({ ticketId: ticket._id, kind: 'MESSAGE', side: 'CLIENT', authorId: session.user.id, authorName: session.user.name, body: values.body, files: stored })
  } catch (err) {
    if (ticket) await SupportTicket.deleteOne({ _id: ticket._id }).catch(() => {})
    await dropFiles(stored)
    throw err
  }

  quietly('new ticket', async () => {
    const [client, managers] = await Promise.all([Client.findById(clientId).select('company contactPerson').lean(), managersOf(ticket)])
    const who = client?.company || client?.contactPerson || session.user.name
    await tell(ticket, [...managers, ...people.map(p => p.userId)], {
      title: urgency === 'URGENT' ? `Urgent ticket from ${who}` : `New ticket from ${who}`, message: `${ticket.number}: ${clip(ticket.subject)}`,
    })
  })
  return ticket
}

/** Someone writes in a ticket. `kind` MESSAGE (the customer sees it) or NOTE (the team only). */
export async function addMessage({ ticket, session, side, person = null, kind = 'MESSAGE', body, files = [], status = null, email = false }) {
  const text = textOf(body, { max: LIMITS.body, what: 'The message', required: !files.length })
  if (status && !STATUSES.includes(status)) throw new TicketError('Unknown status')
  const fromClient = side === 'CLIENT', note = kind === 'NOTE', now = new Date()

  const stored = await storeFiles(files)
  let message
  try {
    message = await TicketMessage.create({
      ticketId: ticket._id, kind, side, authorId: session.user.id, authorName: session.user.name, body: text, files: stored,
      authorKind: fromClient ? null : person?.kind ?? 'EMPLOYEE', email: !fromClient && !note && email ? { state: 'SENDING', to: [], at: now } : null,
    })
  } catch (err) { await dropFiles(stored); throw err }

  // What an answer does to the status unless staff chose one.
  const before = ticket.status
  const after = note ? before
    : fromClient ? (before === 'IN_PROGRESS' ? before : 'OPEN')
    : status ?? (before === 'OPEN' ? 'WAITING' : before)
  const set = note ? { lastNoteAt: now } : { lastMessageAt: now, lastBy: side, ...(fromClient || ticket.firstReplyAt ? {} : { firstReplyAt: now }) }
  if (after !== before) Object.assign(set, { status: after, resolvedAt: after === 'RESOLVED' ? now : null })
  await SupportTicket.updateOne({ _id: ticket._id }, { $set: set })
  await markSeen(ticket._id, session.user.id, now)
  if (after !== before && (fromClient ? before === 'RESOLVED' : after === 'RESOLVED')) {
    await event(ticket, session, fromClient ? 'opened the ticket again by replying' : 'marked the ticket resolved', side)
  }

  quietly('message', async () => {
    const news = { title: `${ticket.number}: ${clip(ticket.subject, 60)}`, message: `${session.user.name}${note ? ' (team note)' : ''}: ${clip(text) || `${stored.length} file${stored.length === 1 ? '' : 's'}`}`, actorId: session.user.id }
    await tell(ticket, await teamOf(ticket), news)
    if (!fromClient && !note) {
      const customers = await customersOf(ticket)
      await createNotification({ userId: customers.map(u => str(u._id)), title: after === 'RESOLVED' ? `${ticket.number} is resolved` : `New reply on ${ticket.number}`, message: clip(text) || clip(ticket.subject), type: 'SUPPORT', link: `${PANEL.CLIENT}/${ticket._id}` })
      if (email) await emailReply(ticket, message)
    }
    await mailPartners(ticket, { actorId: session.user.id, by: session.user.name, text: clip(text, 600) })
  })
  return message
}

export async function markSeen(ticketId, userId, at = new Date()) {
  const quiet = { timestamps: false }
  const hit = await SupportTicket.updateOne({ _id: ticketId, 'seen.userId': userId }, { $set: { 'seen.$.at': at } }, quiet)
  if (!hit.matchedCount) await SupportTicket.updateOne({ _id: ticketId, 'seen.userId': { $ne: userId } }, { $push: { seen: { userId, at } } }, quiet)
}

/** A line in the team's view of the conversation: "<name> <what they did>". */
export function event(ticket, session, body, side = 'TEAM') {
  return TicketMessage.create({ ticketId: ticket._id, kind: 'EVENT', side, authorId: session.user.id, authorName: session.user.name, body })
}

export async function changeTicket({ ticket, session, rights, status, urgency }) {
  const set = {}, said = []
  if (status !== undefined) {
    if (!STATUSES.includes(status)) throw new TicketError('Unknown status')
    if (!rights.status) throw new TicketError('You can\'t change this ticket', 403)
    if (status !== ticket.status) { set.status = status; set.resolvedAt = status === 'RESOLVED' ? new Date() : null; said.push(`set the status to ${STATUS[status].label}`) }
  }
  if (urgency !== undefined) {
    if (!URGENCIES.includes(urgency)) throw new TicketError('Unknown urgency')
    if (!rights.manage) throw new TicketError('Only the ticket\'s manager can change its urgency', 403)
    if (urgency !== ticket.urgency) { set.urgency = urgency; set.urgencyRank = URGENCIES.indexOf(urgency); said.push(`changed the urgency from ${URGENCY[ticket.urgency].label} to ${URGENCY[urgency].label}`) }
  }
  if (!said.length) return
  await SupportTicket.updateOne({ _id: ticket._id }, { $set: set })
  await event(ticket, session, said.join(' and '))
  if (set.status === 'RESOLVED') quietly('resolved', async () => {
    const customers = await customersOf(ticket)
    await createNotification({ userId: customers.map(u => str(u._id)), title: `${ticket.number} is resolved`, message: clip(ticket.subject), type: 'SUPPORT', link: `${PANEL.CLIENT}/${ticket._id}` })
  })
}

/** The customer says it is solved. */
export async function resolveByClient({ ticket, session }) {
  if (ticket.status === 'RESOLVED') return
  await SupportTicket.updateOne({ _id: ticket._id }, { $set: { status: 'RESOLVED', resolvedAt: new Date() } })
  await event(ticket, session, 'marked the ticket resolved', 'CLIENT')
  quietly('resolved by customer', async () => tell(ticket, await teamOf(ticket), { title: `${ticket.number} is resolved`, message: `${session.user.name} says it is solved`, actorId: session.user.id }))
}

// ── People and their work ────────────────────────────────────────────────────

const dueOf = (v) => {
  if (!v) return null
  const d = parseDhakaDay(v)
  if (!d) throw new TicketError('That due date is not a date')
  return new Date(d.next.getTime() - 1000)       // the end of that day in Dhaka
}
const names = (list) => (list.length < 3 ? list.join(' and ') : `${list.slice(0, 2).join(', ')} and ${list.length - 2} more`)

/** Put people on the ticket, with a piece of work each when `task` says what. */
export async function assignPeople({ ticket, session, picked, task, dueDate }) {
  if (!Array.isArray(picked) || !picked.length) throw new TicketError('Pick who should work on it')
  if (picked.length > LIMITS.people) throw new TicketError(`Up to ${LIMITS.people} people at a time`)
  const title = task ? textOf(task, { max: LIMITS.task, what: 'The work' }) : null
  const due   = title ? dueOf(dueDate) : null
  const people = await resolvePeople(picked)
  if (ticket.people.length + people.length > LIMITS.people * 2) throw new TicketError('Too many people on one ticket')

  const added = []
  for (const p of people) {
    // Conditional push: two managers assigning at once add a person once.
    const r = await SupportTicket.updateOne({ _id: ticket._id, 'people.userId': { $ne: p.userId } }, { $push: { people: { ...p, addedBy: session.user.id, addedAt: new Date(), mailedAt: p.kind === 'EMPLOYEE' ? null : new Date() } } })
    if (r.modifiedCount) added.push(p)
  }
  if (title) await makeTasks(ticket, session, people.map(p => p.userId), title, due)
  if (!added.length && !title) throw new TicketError('They are already on this ticket')
  if (added.length) await event(ticket, session, `added ${names(added.map(p => p.name))}`)
  if (title) await event(ticket, session, `gave ${names(people.map(p => p.name))} work: ${title}`)
  if (ticket.status === 'OPEN' && title) await SupportTicket.updateOne({ _id: ticket._id, status: 'OPEN' }, { $set: { status: 'IN_PROGRESS' } })

  quietly('assigned', async () => {
    const fresh = await SupportTicket.findById(ticket._id).lean()
    await tell(fresh, people.map(p => p.userId), { title: title ? `Work for you on ${ticket.number}` : `You were added to ${ticket.number}`, message: title ? clip(title) : clip(ticket.subject), actorId: session.user.id })
    for (const p of people.filter(x => x.kind !== 'EMPLOYEE' && (title || added.includes(x)))) {
      const user = await User.findOne({ _id: p.userId, isActive: true }).select('name email').lean()
      if (mailable(user?.email)) await sendTicketAssignedEmail({ to: user.email, name: user.name, ticket, by: session.user.name, task: title, due: due ? dhakaDayKey(due) : null, path: `${PANEL[p.kind]}/${ticket._id}` }).catch(err => console.error('[support] assigned email', ticket.number, err.message))
    }
  })
}

export async function removePerson({ ticket, session, userId }) {
  const p = ticket.people.find(x => str(x.userId) === str(userId))
  if (!p) throw new TicketError('They are not on this ticket', 404)
  await SupportTicket.updateOne({ _id: ticket._id }, { $pull: { people: { userId: p.userId } } })
  const gone = await TicketTask.deleteMany({ ticketId: ticket._id, userId: p.userId, status: { $ne: 'DONE' } })
  await event(ticket, session, `removed ${p.name}${gone.deletedCount ? ` and their ${gone.deletedCount} open task${gone.deletedCount === 1 ? '' : 's'}` : ''}`)
}

async function makeTasks(ticket, session, userIds, title, dueDate) {
  if (await TicketTask.countDocuments({ ticketId: ticket._id }) + userIds.length > LIMITS.tasks) throw new TicketError('Too many tasks on one ticket')
  await TicketTask.insertMany(userIds.map(userId => ({ ticketId: ticket._id, userId, title, dueDate, createdBy: session.user.id })))
}

/** Another piece of work for someone already on the ticket. */
export async function addTask({ ticket, session, userId, title, dueDate }) {
  const p = ticket.people.find(x => str(x.userId) === str(userId))
  if (!p) throw new TicketError('Add them to the ticket first')
  return assignTaskTo(ticket, session, p, textOf(title, { max: LIMITS.task, what: 'The work' }), dueOf(dueDate))
}
async function assignTaskTo(ticket, session, p, title, due) {
  await makeTasks(ticket, session, [p.userId], title, due)
  await event(ticket, session, `gave ${p.name} work: ${title}`)
  quietly('task', async () => {
    await tell(ticket, [p.userId], { title: `Work for you on ${ticket.number}`, message: clip(title), actorId: session.user.id })
    if (p.kind === 'EMPLOYEE') return
    const user = await User.findOne({ _id: p.userId, isActive: true }).select('name email').lean()
    if (mailable(user?.email)) await sendTicketAssignedEmail({ to: user.email, name: user.name, ticket, by: session.user.name, task: title, due: due ? dhakaDayKey(due) : null, path: `${PANEL[p.kind]}/${ticket._id}` })
  })
}

/** Its owner moves their own work on; a manager may also rename it, move the date or delete it. */
export async function changeTask({ ticket, task, session, rights, status, title, dueDate, rating, remove }) {
  const own = str(task.userId) === str(session.user.id)
  if (rating !== undefined) return rateTask({ ticket, task, session, rights, rating, own })
  if (!own && !rights.manage) throw new TicketError('This is someone else\'s work', 403)
  if ((title !== undefined || dueDate !== undefined || remove) && !rights.manage) throw new TicketError('Only the ticket\'s manager can change the work itself', 403)
  const who = ticket.people.find(p => str(p.userId) === str(task.userId))?.name ?? 'someone'
  if (remove) {
    await TicketTask.deleteOne({ _id: task._id })
    await event(ticket, session, `took back ${who}'s work: ${task.title}`)
    return
  }
  const set = {}
  if (title !== undefined)   set.title = textOf(title, { max: LIMITS.task, what: 'The work' })
  if (dueDate !== undefined) set.dueDate = dueOf(dueDate)
  if (status !== undefined && status !== task.status) {
    if (!TASK_STATUSES.includes(status)) throw new TicketError('Unknown status')
    Object.assign(set, { status, doneAt: status === 'DONE' ? new Date() : null, rating: null, ratedBy: null })
  }
  if (!Object.keys(set).length) return
  await TicketTask.updateOne({ _id: task._id }, { $set: set })
  if (!set.status) return
  await event(ticket, session, `${own ? '' : `set ${who}'s work to ${TASK[status].label}: `}${own ? (status === 'DONE' ? 'finished: ' : status === 'IN_PROGRESS' ? 'started: ' : 'put back to do: ') : ''}${set.title ?? task.title}`)
  if (own && status === 'DONE') quietly('task done', async () => {
    const left = await TicketTask.countDocuments({ ticketId: ticket._id, status: { $ne: 'DONE' } })
    const to = task.createdBy ? [task.createdBy] : await managersOf(ticket)
    await tell(ticket, to, { title: `${session.user.name} finished on ${ticket.number}`, message: left ? `${clip(task.title)} (${left} more to do)` : `${clip(task.title)}. All work on this ticket is done`, actorId: session.user.id })
  })
}

/** Stars for finished work, from a manager or whoever gave it. They count in the person's score. */
async function rateTask({ ticket, task, session, rights, rating, own }) {
  const n = Number(rating)
  if (own) throw new TicketError('You can\'t rate your own work', 403)
  if (!rights.manage && str(task.createdBy) !== str(session.user.id)) throw new TicketError('Only the ticket\'s manager can rate the work', 403)
  if (task.status !== 'DONE') throw new TicketError('Only finished work gets stars')
  if (!Number.isInteger(n) || n < 1 || n > 5) throw new TicketError('Stars go from 1 to 5')
  await TicketTask.updateOne({ _id: task._id }, { $set: { rating: n, ratedBy: session.user.id } })
  if (n !== task.rating) quietly('task rated', () => tell(ticket, [task.userId], { title: '★'.repeat(n), message: `${ticket.number}: ${clip(task.title)}`, actorId: session.user.id }))
}

/** What a ticket is about, for lists and emails. */
export async function aboutNames(tickets) {
  const ids = tickets.map(t => t.projectId).filter(Boolean)
  const [projects, products] = await Promise.all([
    ids.length ? Project.find({ _id: { $in: ids } }).select('name projectCode').lean() : [],
    tickets.some(t => t.productId) ? allProducts() : [],
  ])
  const byId = new Map(projects.map(p => [str(p._id), p]))
  return (t) => {
    const p = t.projectId && byId.get(str(t.projectId))
    if (p) return { type: 'PROJECT', id: str(p._id), name: p.name, code: p.projectCode ?? null }
    return t.productId ? { type: 'PRODUCT', id: t.productId, name: productName(products, t.productId), code: null } : null
  }
}

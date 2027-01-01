/**
 * lib/mobile/events.js — notifications for things people act on from their phones.
 * All fire and forget: they never fail or slow the request that caused them, and nobody
 * is told about their own action.
 */
import { Employee, MailAccount, MailMessage, Project } from '@/models'
import { createNotification } from '@/lib/createNotification'
import { dhakaParts } from '@/lib/dhakaTime'
import { staffWith } from './audience'
import { pushItems } from './push'

const quietly = (fn) => (...args) => { Promise.resolve().then(() => fn(...args)).catch(err => console.error('[notify]', err?.message || err)) }
const others  = (ids, actorId) => [...new Set(ids.filter(Boolean).map(String))].filter(id => id !== String(actorId))
const clip    = (s, n = 140) => { const t = String(s ?? '').replace(/\s+/g, ' ').trim(); return t.length > n ? `${t.slice(0, n - 1)}…` : t }
const MONTHS  = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const day     = (d) => { const p = dhakaParts(d); return `${p.day} ${MONTHS[p.month]}` }
const range   = (a, b) => (day(a) === day(b) ? day(a) : `${day(a)} to ${day(b)}`)
const userOf  = async (employeeId) => (employeeId ? (await Employee.findById(employeeId).select('userId').lean())?.userId : null)

export const leaveRequested = quietly(async (leave, session, name) => {
  const to = others(await staffWith('hr.leaves.approve'), session.user.id)
  if (to.length) await createNotification({ userId: to, title: 'Leave request', message: `${name ?? 'Someone'} asked for ${range(leave.startDate, leave.endDate)} off`, type: 'LEAVE', link: '/admin/leaves' })
})

export const leaveDecided = quietly(async (leave, session) => {
  const to = others([await userOf(leave.employeeId?._id ?? leave.employeeId)], session.user.id)
  if (to.length) await createNotification({ userId: to, title: leave.status === 'APPROVED' ? 'Leave approved' : 'Leave not approved', message: range(leave.startDate, leave.endDate), type: 'LEAVE', link: '/admin/leaves' })
})

export const leadAssigned = quietly(async (lead, session) => {
  const to = others([await userOf(lead.assignedToId?._id ?? lead.assignedToId)], session.user.id)
  if (to.length) await createNotification({ userId: to, title: 'Lead assigned to you', message: [lead.name, lead.company].filter(Boolean).join(', '), type: 'LEAD', link: `/admin/leads/${lead._id ?? lead.id}` })
})

export const discussionPosted = quietly(async (projectId, content, session) => {
  const p = await Project.findById(projectId).select('name projectManagerId teamMembers').lean()
  const to = others([p?.projectManagerId, ...(p?.teamMembers ?? [])], session.user.id)
  if (to.length) await createNotification({ userId: to, title: p.name, message: `${session.user.name}: ${clip(content)}`, type: 'MESSAGE', link: `/admin/projects/${projectId}?tab=discussion` })
})

export const taskCommented = quietly(async (task, content, session) => {
  // The person doing it and the one who checks it.
  const to = others([await userOf(task?.assignedEmployeeId), task?.reviewerId ?? task?.createdBy], session.user.id)
  if (to.length) await createNotification({ userId: to, title: task.title, message: `${session.user.name}: ${clip(content)}`, type: 'COMMENT', link: `/admin/tasks?task=${task._id}` })
})

export const expenseSubmitted = quietly(async (expense, session) => {
  const to = others(await staffWith('finance.payments.confirm'), session.user.id)
  const amount = `${expense.currency === 'BDT' ? '৳' : `${expense.currency} `}${Number(expense.amount).toLocaleString('en-IN')}`
  if (to.length) await createNotification({ userId: to, title: 'Expense to review', message: `${amount}, ${clip(expense.title, 80)}`, type: 'EXPENSE', link: `/admin/accounts?tab=requests&expense=${expense._id}` })
})

// New mail goes to phones only: the mailbox itself is the list, the bell stays quiet.
export const mailArrived = quietly(async (accountId, messageIds) => {
  const [account, msgs] = await Promise.all([
    MailAccount.findById(accountId).select('email name assignedUsers').lean(),
    MailMessage.find({ _id: { $in: messageIds }, seen: false }).sort({ date: -1 }).select('from subject').lean(),
  ])
  if (!msgs.length || !account?.assignedUsers?.length) return
  const from  = msgs[0].from?.name || msgs[0].from?.address || account.email
  const title = msgs.length > 1 ? `${msgs.length} new emails` : from
  const text  = msgs.length > 1 ? clip(`${from}: ${msgs[0].subject || 'No subject'}`) : clip(msgs[0].subject || 'No subject')
  const link  = msgs.length > 1 ? '/admin/mail' : `/admin/mail?message=${msgs[0]._id}`
  await pushItems(account.assignedUsers.map(userId => ({ userId, title, message: text, type: 'NEW_MAIL', link })))
})

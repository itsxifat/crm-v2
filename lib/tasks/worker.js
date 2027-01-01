/**
 * lib/tasks/worker.js — reminders by the clock (started from instrumentation.js), for tasks
 * and for work on support tickets:
 *   the day before, or the same day when it was given that late, to the person doing it
 *   after the deadline, to them and to whoever checks the work
 * Between 09:00 and 20:00 Dhaka. Each goes out once per deadline: the record is claimed
 * first, so it does not matter how many processes run, and a moved deadline counts as new.
 */
import connectDB from '@/lib/mongodb'
import { Employee, SupportTicket, Task, TicketTask, User } from '@/models'
import { createNotification } from '@/lib/createNotification'
import { DHAKA_OFFSET_MS, dhakaDayKey, dhakaDayStart } from '@/lib/dhakaTime'
import { PANEL } from '@/lib/support/constants'
import { deadlineOf } from './deadline'
import { checkersOf, dueText, taskLink } from './service'

const TICK_MS = 5 * 60_000
const FROM = 9 * 60, UNTIL = 20 * 60
const FRESH = 3 * 3_600_000
const KEEP = 3                     // days: after longer downtime nobody is flooded with old deadlines

const minuteOf = (now) => Math.floor(((now.getTime() + DHAKA_OFFSET_MS) % 86_400_000) / 60_000)
const clip = (s) => (s.length > 120 ? `${s.slice(0, 119)}…` : s)

async function claim(Model, row, key) {
  const r = await Model.updateOne({ _id: row._id, dueDate: row.dueDate, [`reminded.${key}`]: { $ne: row.dueDate } }, { $set: { [`reminded.${key}`]: row.dueDate } }, { timestamps: false })
  return r.modifiedCount === 1
}
const soonText = (due, now, text) => (dhakaDayKey(due) === dhakaDayKey(now) ? 'Due today' : 'Due tomorrow') + (text.includes(':') ? ` at ${text.split(', ')[1]}` : '')

async function tasks(now) {
  const window = { $gte: dhakaDayStart(now, -KEEP), $lt: dhakaDayStart(now, 2) }
  const rows = await Task.find({ status: { $in: ['TODO', 'IN_PROGRESS'] }, assignedEmployeeId: { $ne: null }, assignmentStatus: { $ne: 'DECLINED' }, dueDate: window })
    .select('title dueDate dueHasTime assignedEmployeeId createdBy reviewerId projectId reminded createdAt').lean()
  const users = new Map((await Employee.find({ _id: { $in: rows.map(r => r.assignedEmployeeId) }, resigned: { $ne: true } }).select('userId').lean()).map(e => [String(e._id), String(e.userId)]))
  for (const t of rows) {
    const userId = users.get(String(t.assignedEmployeeId)), due = deadlineOf(t), late = due < now
    // Just given: they were told the deadline a moment ago.
    if (!userId || (!late && now - t.createdAt < FRESH) || !(await claim(Task, t, late ? 'lateFor' : 'soonFor'))) continue
    const link = taskLink(t)
    if (!late) { await createNotification({ userId, title: soonText(due, now, dueText(t)), message: clip(t.title), type: 'TASK', link }); continue }
    await createNotification({ userId, title: 'This task is late', message: `${clip(t.title)}. It was due ${dueText(t)}`, type: 'TASK', link })
    const to = (await checkersOf(t)).map(String).filter(id => id !== userId)
    if (to.length) {
      const name = (await User.findById(userId).select('name').lean())?.name ?? 'Someone'
      await createNotification({ userId: to, title: `${name} is late`, message: `${clip(t.title)}. It was due ${dueText(t)}`, type: 'TASK', link })
    }
  }
}

async function ticketWork(now) {
  const rows = await TicketTask.find({ status: { $ne: 'DONE' }, dueDate: { $gte: dhakaDayStart(now, -KEEP), $lt: dhakaDayStart(now, 2) } }).lean()
  const tickets = new Map((await SupportTicket.find({ _id: { $in: rows.map(r => r.ticketId) } }).select('number people').lean()).map(t => [String(t._id), t]))
  for (const w of rows) {
    const ticket = tickets.get(String(w.ticketId)), p = ticket?.people.find(x => String(x.userId) === String(w.userId)), late = w.dueDate < now
    if (!p || (!late && now - w.createdAt < FRESH) || !(await claim(TicketTask, w, late ? 'lateFor' : 'soonFor'))) continue
    await createNotification({ userId: w.userId, title: `${late ? 'Late' : soonText(w.dueDate, now, '')}: ${ticket.number}`, message: clip(w.title), type: 'TASK', link: `${PANEL[p.kind]}/${ticket._id}` })
    if (late && w.createdBy && String(w.createdBy) !== String(w.userId)) await createNotification({ userId: w.createdBy, title: `${p.name} is late on ${ticket.number}`, message: clip(w.title), type: 'TASK', link: `${PANEL.EMPLOYEE}/${ticket._id}` })
  }
}

export async function runTaskReminders(now = new Date()) {
  const minute = minuteOf(now)
  if (minute < FROM || minute >= UNTIL) return
  await connectDB()
  for (const [name, job] of [['tasks', tasks], ['ticket work', ticketWork]]) {
    try { await job(now) } catch (err) { console.error(`[tasks-worker] ${name}:`, err?.message || err) }
  }
}

export function startTasksWorker() {
  const G = globalThis
  if (G.__tasksWorker) return
  let busy = false
  G.__tasksWorker = setInterval(async () => {
    if (busy) return
    busy = true
    try { await runTaskReminders() } catch (err) { console.error('[tasks-worker]', err?.message || err) } finally { busy = false }
  }, TICK_MS)
  G.__tasksWorker.unref?.()
}

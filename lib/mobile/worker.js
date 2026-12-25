/**
 * lib/mobile/worker.js — the pushes that happen by the clock (started from
 * instrumentation.js): a morning brief, and a reminder before calendar events.
 *
 * Every process may tick. Each send is claimed first in `mobile_push_claims` (unique _id),
 * so it goes out once however many processes are running or restarting.
 */
import mongoose from 'mongoose'
import connectDB from '@/lib/mongodb'
import { User, MobileDevice, PushPreference } from '@/models'
import { authOptions } from '@/lib/auth'
import { dhakaDayKey, DHAKA_OFFSET_MS } from '@/lib/dhakaTime'
import { findOccurrences } from '@/lib/organizer/events'
import { mintClaims } from './tokens'
import { pushAccount, pushItems } from './push'
import { todayFor } from './today'

const TICK_MS       = 60_000
const BRIEF_FROM    = 9 * 60        // 09:00 Dhaka…
const BRIEF_UNTIL   = 11 * 60       // …a server that was down until 11 still sends it
const REMIND_MIN    = 15
const STAFF         = ['SUPER_ADMIN', 'MANAGER', 'EMPLOYEE']

let indexed = false
async function claim(key) {
  const coll = mongoose.connection.db.collection('mobile_push_claims')
  if (!indexed) { await coll.createIndex({ at: 1 }, { expireAfterSeconds: 3 * 86_400 }); indexed = true }
  try { await coll.insertOne({ _id: key, at: new Date() }); return true } catch (err) {
    if (err?.code === 11000) return false
    throw err
  }
}

const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`

export function briefText({ agenda, overdueTasks, approvals }) {
  const n = (kind) => agenda.filter(a => a.kind === kind).length
  const due = agenda.filter(a => a.kind === 'TASK' && !a.late).length
  return [
    due && `${plural(due, 'task')} due`,
    overdueTasks && `${overdueTasks} overdue`,
    n('LEAD') && plural(n('LEAD'), 'follow-up'),
    n('EVENT') && plural(n('EVENT'), 'event'),
    n('TODO') && plural(n('TODO'), 'to-do'),
    approvals && `${approvals} to decide`,
  ].filter(Boolean).join(', ')
}

async function morningBrief(now) {
  const minute = Math.floor(((now.getTime() + DHAKA_OFFSET_MS) % 86_400_000) / 60_000)
  if (minute < BRIEF_FROM || minute >= BRIEF_UNTIL) return
  const devices = await MobileDevice.find({ revokedAt: null, expiresAt: { $gt: now }, pushToken: { $type: 'string' } }).lean()
  const byUser  = new Map(devices.map(d => [String(d.userId), d]))
  const [users, off] = await Promise.all([
    User.find({ _id: { $in: [...byUser.keys()] }, isActive: true, role: { $in: STAFF } }).lean(),
    PushPreference.find({ morningBrief: false }).distinct('userId'),
  ])
  const skip = new Set(off.map(String))
  for (const user of users) {
    if (skip.has(String(user._id)) || !(await claim(`brief:${dhakaDayKey(now)}:${user._id}`))) continue
    const token   = await authOptions.callbacks.jwt({ token: await mintClaims(user, byUser.get(String(user._id))) })
    const session = await authOptions.callbacks.session({ session: { user: { name: user.name, email: user.email } }, token })
    const text    = briefText(await todayFor(session, now))
    if (text) await pushItems([{ userId: user._id, title: 'Your day', message: text, type: 'BRIEF', link: '/admin' }])
  }
}

// Organizer events have no guest list, so the reminder goes to whoever made the event.
async function eventReminders(now) {
  const until = new Date(now.getTime() + REMIND_MIN * 60_000)
  const { pairs } = await findOccurrences({ from: now, to: until })
  for (const { ev, occ } of pairs) {
    const start = new Date(occ.start)
    if (ev.allDay || !ev.createdBy || start <= now || start > until) continue
    if (!(await claim(`event:${ev._id}:${start.getTime()}`))) continue
    const mins = Math.max(1, Math.round((start - now) / 60_000))
    await pushItems([{ userId: ev.createdBy, title: ev.title, message: `Starts in ${plural(mins, 'minute')}${ev.location ? `, ${ev.location}` : ''}`,
      type: 'CALENDAR', link: `/admin/organizer/${ev.organizerId}?tab=calendar` }])
  }
}

export async function runMobileJobs(now = new Date()) {
  await connectDB()
  if (!(await pushAccount())) return
  for (const [name, job] of [['brief', morningBrief], ['events', eventReminders]]) {
    try { await job(now) } catch (err) { console.error(`[mobile-worker] ${name}:`, err?.message || err) }
  }
}

export function startMobileWorker() {
  const G = globalThis
  if (G.__mobileWorker) return
  let busy = false
  G.__mobileWorker = setInterval(async () => {
    if (busy) return
    busy = true
    try { await runMobileJobs() } catch (err) { console.error('[mobile-worker]', err?.message || err) } finally { busy = false }
  }, TICK_MS)
  G.__mobileWorker.unref?.()
}

/**
 * lib/tasks/deadline.js — when a task is due and how late it is. Pure (browser and server).
 *
 * A deadline is a day ("until the end of Thursday") or a day with a time. Days are Dhaka
 * days. Older tasks and the phone app store a moment inside the day; only the day counts
 * for those.
 */
import { dhakaDayKey, dhakaDayStart, parseDhakaDay, DHAKA_OFFSET_MS } from '@/lib/dhakaTime'

const DAY = 86_400_000
const LOCAL = /^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2})$/

/** The last moment of the Dhaka day `offset` days after the one holding `date`. */
export const endOfDay = (date, offset = 0) => new Date(dhakaDayStart(date, offset + 1).getTime() - 1000)

/**
 * What a form or an app sent → { dueDate, dueHasTime }, or null when it is no date.
 *   '2027-01-07'               the whole day
 *   '2027-01-07T15:30'         that time in Dhaka
 *   '2027-01-07T12:00:00.000Z' (older clients) the Dhaka day it falls on
 */
export function parseDue(value) {
  if (value === null || value === undefined || value === '') return { dueDate: null, dueHasTime: false }
  const s = String(value).trim()
  const day = parseDhakaDay(s)
  if (day) return { dueDate: new Date(day.next.getTime() - 1000), dueHasTime: false }
  const local = LOCAL.exec(s)
  if (local) {
    const d = parseDhakaDay(local[1]), h = Number(local[2]), m = Number(local[3])
    return d && h < 24 && m < 60 ? { dueDate: new Date(d.start.getTime() + (h * 60 + m) * 60_000), dueHasTime: true } : null
  }
  if (!/^\d{4}-\d{2}-\d{2}T/.test(s)) return null
  const at = new Date(s)
  return Number.isNaN(at.getTime()) ? null : { dueDate: endOfDay(at), dueHasTime: false }
}

/** The moment after which the task is late, or null without a deadline. */
export const deadlineOf = (t) => (!t?.dueDate ? null : t.dueHasTime ? new Date(t.dueDate) : endOfDay(t.dueDate))

/** For a form: 'YYYY-MM-DD' and 'HH:mm' ('' for a whole day). */
export function dueParts(t) {
  if (!t?.dueDate) return { day: '', time: '' }
  return { day: dhakaDayKey(t.dueDate), time: t.dueHasTime ? new Date(new Date(t.dueDate).getTime() + DHAKA_OFFSET_MS).toISOString().slice(11, 16) : '' }
}

/** Mongo: deadline has passed. A whole day is over when the next one starts. */
export const pastDue = (now = new Date()) => ({ $or: [
  { dueHasTime: true, dueDate: { $ne: null, $lt: now } },
  { dueHasTime: { $ne: true }, dueDate: { $ne: null, $lt: dhakaDayStart(now) } },
] })

/**
 * Days late: 0 when on time, otherwise the days after the deadline up to `at`, not counting
 * the days the person was on approved leave. Hours after a timed deadline count as one day.
 * @param {Set<string>} [leave] 'YYYY-MM-DD' days on leave
 */
export function daysLate(at, deadline, leave) {
  if (!deadline || !at || new Date(at) <= new Date(deadline)) return 0
  const from = dhakaDayKey(deadline), to = dhakaDayKey(at)
  if (from === to) return leave?.has(to) ? 0 : 1
  let n = 0
  for (let d = dhakaDayStart(deadline, 1); dhakaDayKey(d) <= to; d = new Date(d.getTime() + DAY)) {
    if (!leave?.has(dhakaDayKey(d))) n++
    if (n > 3650) break
  }
  return n
}

/** The days covered by leave records, as day keys. */
export function leaveDays(leaves) {
  const out = new Set()
  for (const l of leaves ?? []) {
    const end = dhakaDayKey(l.endDate)
    for (let d = dhakaDayStart(l.startDate), i = 0; dhakaDayKey(d) <= end && i < 400; d = new Date(d.getTime() + DAY), i++) out.add(dhakaDayKey(d))
  }
  return out
}

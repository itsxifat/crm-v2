/**
 * lib/tasks/score.js — how well someone does their tasks, 0–100. Pure (browser and server).
 *
 * One task is scored on up to three things; a thing that can't be judged (no stars given, no
 * deadline) is left out and the others count for more:
 *   quality   the stars: 1 star = 20 … 5 stars = 100
 *   deadline  handed in on time = 100, one day late = 70, then 10 less for each further day
 *   first     right the first time = 100, sent back once = 60, twice = 30, more = 0
 * A task whose deadline has passed and that is not handed in counts 0 until it is.
 * A person's score is the average, where urgent work counts four times as much as low.
 *
 * Not scored: work someone gave themselves, cancelled and declined tasks, work that waits
 * for its check, and work given before the day scoring starts. A deadline that had passed
 * before the work was given is left out.
 */
import { PRIORITY } from './constants'
import { daysLate, deadlineOf } from './deadline'

export const PARTS = {
  quality:  { label: 'Quality',        hint: 'The stars given when the work is checked' },
  deadline: { label: 'Deadlines',      hint: '100 on time, 70 one day late, 10 less for each day after that' },
  first:    { label: 'Right first time', hint: '100 when nothing is sent back, 60 after one return, 30 after two' },
}
export const DEFAULT_WEIGHTS = { quality: 50, deadline: 35, first: 15 }

export const deadlinePoints = (late) => (late <= 0 ? 100 : Math.max(0, 80 - late * 10))
export const returnPoints   = (returns) => [100, 60, 30][returns] ?? 0

/** What a score is called. */
export function grade(score) {
  if (score === null || score === undefined) return { label: 'No score yet', tone: 'none' }
  if (score >= 90) return { label: 'Excellent', tone: 'good' }
  if (score >= 75) return { label: 'Good', tone: 'good' }
  if (score >= 60) return { label: 'Fair', tone: 'fair' }
  return { label: 'Needs attention', tone: 'low' }
}

const round = (n) => Math.round(n)

/** Parts that could be judged → their weighted average, or null. */
function weigh(parts, weights) {
  let sum = 0, total = 0
  for (const k of Object.keys(PARTS)) {
    if (parts[k] === null || parts[k] === undefined || !weights[k]) continue
    sum += parts[k] * weights[k]; total += weights[k]
  }
  return total ? sum / total : null
}

/** One task's facts, whichever kind of work it is → its score, or null when it does not count. */
export function scoreOf({ done, doneAt, dueAt, rating = null, returns = null, lateDays = 0, overdueDays = 0, priority = 'MEDIUM' }, weights = DEFAULT_WEIGHTS) {
  const weight = PRIORITY[priority]?.weight ?? 2
  if (!done) return overdueDays > 0 ? { score: 0, weight, late: true, lateDays: overdueDays, parts: { quality: null, deadline: 0, first: null }, at: dueAt, open: true } : null
  const parts = { quality: rating ? rating * 20 : null, deadline: dueAt ? deadlinePoints(lateDays) : null, first: returns === null ? null : returnPoints(returns) }
  const score = weigh(parts, weights)
  return score === null ? null : { score: round(score), weight, late: lateDays > 0, lateDays, parts, at: doneAt, open: false, rating }
}

const same = (a, b) => !!a && !!b && String(a) === String(b)

/** When the work was given to whoever has it now. */
export const givenAt = (w) => w.givenAt ?? w.createdAt ?? null
/** Given before the day scoring starts (lib/tasks/weights.js): never scored. */
export const beforeStart = (w, start) => !!start && !!givenAt(w) && new Date(givenAt(w)) < new Date(start)
/** A deadline that had already passed when the work was given says nothing about the person. */
const fair = (due, w) => (due && givenAt(w) && new Date(due) < new Date(givenAt(w)) ? null : due ?? null)

/** A Task (lean) → scoreOf input, or null when it never counts. `userId` is the assignee's login. */
export function taskFacts(t, { userId, leave, start = null, now = new Date() } = {}) {
  if (!t.assignedEmployeeId || t.status === 'CANCELLED' || t.status === 'IN_REVIEW' || t.assignmentStatus === 'DECLINED') return null
  if (same(t.createdBy, userId) || beforeStart(t, start)) return null
  const due = fair(deadlineOf(t), t), priority = t.priority
  if (t.status !== 'COMPLETED') {
    // Asked for more time before the deadline and still waiting for the answer: not held against them.
    if (t.timeRequest?.state === 'OPEN' && due && new Date(t.timeRequest.at) <= due) return null
    return { done: false, dueAt: due, overdueDays: due ? daysLate(now, due, leave) : 0, priority }
  }
  // Hand-ins of someone who had the task before are not this person's.
  const subs = (t.submissions ?? []).filter(s => !userId || same(s.by, userId)).map(s => ({ ...s, dueAt: fair(s.dueAt, t) }))
  // Every hand-in is held against the deadline it had then; the worst one counts.
  const lateDays = subs.length ? Math.max(...subs.map(s => daysLate(s.at, s.dueAt, leave))) : daysLate(t.completedAt, due, leave)
  const hadDue   = subs.length ? subs.some(s => s.dueAt) : !!due
  return { done: true, doneAt: t.completedAt ?? t.updatedAt, dueAt: hadDue ? due ?? subs.at(-1)?.dueAt : null, lateDays, rating: t.rating ?? null,
    returns: subs.length ? subs.filter(s => s.review?.decision === 'RETURN').length : null, priority }
}

/** The same for work on a support ticket; the ticket's urgency is its priority. */
export function ticketWorkFacts(w, { urgency, leave, start = null, now = new Date() } = {}) {
  if (same(w.createdBy, w.userId) || beforeStart(w, start)) return null
  const due = fair(w.dueDate, w)
  if (w.status !== 'DONE') return { done: false, dueAt: due, overdueDays: due ? daysLate(now, due, leave) : 0, priority: urgency }
  return { done: true, doneAt: w.doneAt, dueAt: due, lateDays: daysLate(w.doneAt, due, leave), rating: w.rating ?? null, returns: null, priority: urgency }
}

/** Many scored tasks → one person's result. */
export function summarise(rows) {
  const avg = (pick) => {
    let sum = 0, total = 0
    for (const r of rows) { const v = pick(r); if (v === null || v === undefined) continue; sum += v * r.weight; total += r.weight }
    return total ? round(sum / total) : null
  }
  const done = rows.filter(r => !r.open), rated = done.filter(r => r.rating), dated = rows.filter(r => r.parts.deadline !== null)
  return {
    score: avg(r => r.score), count: rows.length, done: done.length,
    parts: { quality: avg(r => r.parts.quality), deadline: avg(r => r.parts.deadline), first: avg(r => r.parts.first) },
    stars: rated.length ? Math.round(rated.reduce((n, r) => n + r.rating, 0) / rated.length * 10) / 10 : null, rated: rated.length,
    onTime: dated.length ? round(dated.filter(r => !r.late).length / dated.length * 100) : null, dated: dated.length,
    lateNow: rows.filter(r => r.open).length, sentBack: done.filter(r => r.parts.first !== null && r.parts.first < 100).length,
  }
}

/** Weights as saved or typed → three whole numbers that add up to 100, or null. */
export function cleanWeights(w) {
  const out = {}
  for (const k of Object.keys(PARTS)) {
    const n = Number(w?.[k])
    if (!Number.isInteger(n) || n < 0 || n > 100) return null
    out[k] = n
  }
  return Object.values(out).reduce((a, b) => a + b, 0) === 100 ? out : null
}

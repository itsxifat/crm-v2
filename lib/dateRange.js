/**
 * lib/dateRange.js — the date range every list can be filtered by.
 * Days are 'YYYY-MM-DD' calendar days in Asia/Dhaka; both ends are included.
 * Pure: used by the lists in the browser and by the API routes.
 */
import { dhakaDayKey, parseDhakaDay } from '@/lib/dhakaTime'

/** Nothing picked. */
export const NO_RANGE = { from: '', to: '' }

/**
 * Mongo condition for a date field from the request's startDate / endDate.
 * @returns {{ range: { $gte?: Date, $lt?: Date } | null, error?: string }}
 */
export function rangeFromParams(searchParams, { from = 'startDate', to = 'endDate' } = {}) {
  const a = searchParams.get(from), b = searchParams.get(to)
  if (!a && !b) return { range: null }
  const start = a ? parseDhakaDay(a) : null, end = b ? parseDhakaDay(b) : null
  if ((a && !start) || (b && !end)) return { range: null, error: 'Invalid date range' }
  return { range: { ...(start ? { $gte: start.start } : {}), ...(end ? { $lt: end.next } : {}) } }
}

/** Is `date` inside the picked range? A row without a date is hidden once a range is picked. */
export function inRange(date, { from, to } = {}) {
  if (!from && !to) return true
  if (!date) return false
  const d = new Date(date)
  if (Number.isNaN(d.getTime())) return false
  const key = dhakaDayKey(d)
  return (!from || key >= from) && (!to || key <= to)
}

/** Put a picked range on a URLSearchParams as startDate / endDate. */
export function addRange(params, { from, to } = {}) {
  if (from) params.set('startDate', from)
  if (to)   params.set('endDate', to)
  return params
}

const pad = (n) => String(n).padStart(2, '0')
const key = (y, m, d) => { const t = new Date(Date.UTC(y, m, d)); return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}` }

/** The quick choices of the picker, from today's date in Dhaka. */
export function rangePresets(today = dhakaDayKey()) {
  const [y, m, d] = today.split('-').map(Number)
  return [
    { label: 'Today',        from: today,              to: today },
    { label: 'Yesterday',    from: key(y, m - 1, d - 1), to: key(y, m - 1, d - 1) },
    { label: 'Last 7 days',  from: key(y, m - 1, d - 6), to: today },
    { label: 'Last 30 days', from: key(y, m - 1, d - 29), to: today },
    { label: 'This month',   from: key(y, m - 1, 1),   to: key(y, m, 0) },
    { label: 'Last month',   from: key(y, m - 2, 1),   to: key(y, m - 1, 0) },
    { label: 'This year',    from: `${y}-01-01`,       to: `${y}-12-31` },
  ]
}

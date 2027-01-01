/**
 * lib/mobile/categories.js — what kinds of push a person can turn off, and which kind
 * each Notification.type belongs to. A category key is also the Android notification
 * channel id, so the phone's own per-channel settings line up with the app's.
 * Pure: no server imports (the send screen uses it too).
 */
export const PUSH_CATEGORIES = [
  { key: 'work',          label: 'Tasks & projects',    types: ['TASK', 'PROJECT'] },
  { key: 'chat',          label: 'Discussions & tickets', types: ['MESSAGE', 'COMMENT', 'SUPPORT'] },
  { key: 'sales',         label: 'Leads & quotations',  types: ['LEAD', 'QUOTATION', 'CLIENT'] },
  { key: 'money',         label: 'Payments & expenses', types: ['PAYMENT', 'EXPENSE', 'INVOICE', 'SALARY', 'PURCHASE'] },
  { key: 'people',        label: 'Leave & HR',          types: ['LEAVE', 'ATTENDANCE', 'EMPLOYEE'] },
  { key: 'assets',        label: 'Equipment',           types: ['ASSET'] },
  { key: 'mail',          label: 'New mail',            types: ['MAIL', 'NEW_MAIL'] },
  { key: 'calendar',      label: 'Calendar & brief',    types: ['CALENDAR', 'BRIEF'] },
  { key: 'announcements', label: 'Announcements',       types: ['ANNOUNCEMENT'] },
  { key: 'other',         label: 'Everything else',     types: [] },
]

export const CATEGORY_KEYS = PUSH_CATEGORIES.map(c => c.key)

const BY_TYPE = new Map(PUSH_CATEGORIES.flatMap(c => c.types.map(t => [t, c.key])))

/** The category key of a notification type; unknown types land in 'other'. */
export const categoryOf = (type) => BY_TYPE.get(String(type ?? '').toUpperCase()) ?? 'other'

const minutes = (hhmm) => {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(hhmm ?? ''))
  if (!m || Number(m[1]) > 23 || Number(m[2]) > 59) return null
  return Number(m[1]) * 60 + Number(m[2])
}

/** Is `nowMin` (minutes since midnight) inside from → to? The window may pass midnight. */
export function inQuietHours(nowMin, from, to) {
  const a = minutes(from), b = minutes(to)
  if (a === null || b === null || a === b) return false
  return a < b ? nowMin >= a && nowMin < b : nowMin >= a || nowMin < b
}

export const isTimeOfDay = (v) => minutes(v) !== null

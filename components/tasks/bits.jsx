'use client'

import { Fragment, useState } from 'react'
import { Star } from 'lucide-react'
import Avatar from '@/components/ui/Avatar'
import Badge from '@/components/ui/Badge'
import { when } from '@/components/support/bits'
import { cn } from '@/lib/utils'
import { dhakaDayKey } from '@/lib/dhakaTime'
import { PRIORITY, STARS, STATUS } from '@/lib/tasks/constants'
import { grade } from '@/lib/tasks/score'

export { when, day } from '@/components/support/bits'

export const PriorityBadge = ({ priority, ...p }) => <Badge variant={PRIORITY[priority]?.variant} {...p}>{PRIORITY[priority]?.label}</Badge>

/** Where a piece of work stands, in the words of whoever looks at it. */
export function StateBadge({ row, ...p }) {
  if (row.declined) return <Badge variant="danger" {...p}>Declined</Badge>
  if (row.asksTime) return <Badge variant="warning" {...p}>Asks for time</Badge>
  if (row.returned && row.status !== 'IN_REVIEW') return <Badge variant="orange" {...p}>Sent back</Badge>
  if (row.status === 'IN_REVIEW') return <Badge variant="purple" {...p}>{row.mine ? 'Waiting for check' : 'To check'}</Badge>
  if (row.isNew && row.mine) return <Badge variant="primary" {...p}>New</Badge>
  return <Badge variant={STATUS[row.status]?.variant} {...p}>{STATUS[row.status]?.label}</Badge>
}

const DAY = 86_400_000
const dayNumber = (d) => Math.round(new Date(`${dhakaDayKey(d)}T00:00:00Z`).getTime() / DAY)

/** "Today", "Tomorrow", "in 3 days", "2 days late", or the date. */
export function dueWords(due, hasTime, { late = false } = {}) {
  if (!due) return 'No deadline'
  const n = dayNumber(due) - dayNumber(new Date()), time = hasTime ? `, ${when(due).split(/[ ,]+/).at(-1)}` : ''
  if (late) return n === 0 ? `Was due today${time}` : n === -1 ? '1 day late' : `${-n} days late`
  if (n === 0) return `Today${time}`
  if (n === 1) return `Tomorrow${time}`
  return n > 1 && n < 7 ? `In ${n} days${time}` : when(due, { time: hasTime })
}
/** '2027-01-01' → "1 Jan 2027" */
export const startDay = (d) => new Date(`${d}T12:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })

export const fullDue = (due, hasTime) => (due ? `${new Date(due).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })}${hasTime ? `, ${when(due).split(/[ ,]+/).at(-1)}` : ''}` : 'No deadline')

/** Stars: to look at, or with `onChange` to give. */
export function Stars({ value, onChange, size = 'size-4', className, disabled }) {
  const [over, setOver] = useState(0)
  const shown = over || value || 0
  if (!onChange) return (
    <span className={cn('inline-flex items-center gap-0.5', className)} role="img" aria-label={value ? `${value} of 5 stars` : 'No stars'} title={value ? `${value} of 5: ${STARS[Math.round(value)]}` : undefined}>
      {[1, 2, 3, 4, 5].map(n => <Star key={n} className={cn(size, n <= Math.round(shown) ? 'fill-amber-400 text-amber-400' : 'text-gray-300')} />)}
    </span>
  )
  return (
    <span className={cn('inline-flex flex-wrap items-center gap-2', className)} onMouseLeave={() => setOver(0)}>
      <span className="inline-flex" role="radiogroup" aria-label="Stars">
        {[1, 2, 3, 4, 5].map(n => (
          <button key={n} type="button" role="radio" aria-checked={value === n} aria-label={`${n} ${n === 1 ? 'star' : 'stars'}: ${STARS[n]}`} disabled={disabled} onMouseEnter={() => setOver(n)} onFocus={() => setOver(n)} onBlur={() => setOver(0)} onClick={() => onChange(n)}
            className="rounded-md p-1 outline-none transition-transform hover:scale-110 focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:opacity-50">
            <Star className={cn('size-7', n <= shown ? 'fill-amber-400 text-amber-400' : 'text-gray-300')} />
          </button>
        ))}
      </span>
      <span className="min-w-[9rem] text-[13px] text-muted-foreground">{STARS[shown] ?? 'How good is it?'}</span>
    </span>
  )
}

const TONE = { good: 'text-emerald-700', fair: 'text-amber-700', low: 'text-red-700', none: 'text-gray-400' }
export const toneText = (score) => TONE[grade(score).tone]

/** "86 Good" */
export function Score({ score, big = false, className }) {
  const g = grade(score)
  if (score === null || score === undefined) return <span className={cn('text-[13px] text-gray-400', className)}>No score yet</span>
  return (
    <span className={cn('inline-flex items-baseline gap-2', className)}>
      <span className={cn('font-semibold tracking-tight text-gray-900', big ? 'text-4xl' : 'text-sm tabular-nums')}>{score}</span>
      <span className={cn('font-medium', big ? 'text-sm' : 'text-xs', TONE[g.tone])}>{g.label}</span>
    </span>
  )
}

export function Person({ person, label, sub, size = 'xs', className }) {
  if (!person) return <span className="text-[13px] text-gray-400">Nobody</span>
  return (
    <span className={cn('inline-flex min-w-0 items-center gap-2', className)}>
      <Avatar name={person.name} src={person.avatar} size={size} />
      <span className="min-w-0"><span className="block truncate text-[13px] text-gray-900">{label ?? person.name}</span>{sub && <span className="block truncate text-xs text-muted-foreground">{sub}</span>}</span>
    </span>
  )
}

/** Text as typed, with its web addresses as links. */
export function Text({ children, className }) {
  const parts = String(children ?? '').split(/(https?:\/\/[^\s<>"]+)/g)
  return (
    <p className={cn('whitespace-pre-wrap break-words text-sm leading-relaxed text-gray-800', className)}>
      {parts.map((t, i) => {
        if (i % 2 === 0) return <Fragment key={i}>{t}</Fragment>
        const end = t.match(/[).,;:!?]+$/)?.[0] ?? '', href = end ? t.slice(0, -end.length) : t
        return <Fragment key={i}><a href={href} target="_blank" rel="noopener noreferrer" className="text-brand underline underline-offset-2">{href}</a>{end}</Fragment>
      })}
    </p>
  )
}

export const humanize = (s) => { const t = String(s ?? '').replace(/_/g, ' ').toLowerCase(); return t.charAt(0).toUpperCase() + t.slice(1) }

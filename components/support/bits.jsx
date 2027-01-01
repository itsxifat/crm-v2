'use client'

import { Box, FolderOpen, MessageCircleQuestion } from 'lucide-react'
import { format, isThisYear, isToday, isYesterday } from 'date-fns'
import Badge from '@/components/ui/Badge'
import Avatar from '@/components/ui/Avatar'
import { cn } from '@/lib/utils'
import { KIND, STATUS, TASK, URGENCY } from '@/lib/support/constants'

export const StatusBadge  = ({ status, client, ...p }) => <Badge variant={STATUS[status]?.variant} dot {...p}>{client ? STATUS[status]?.client : STATUS[status]?.label}</Badge>
export const UrgencyBadge = ({ urgency, ...p }) => <Badge variant={URGENCY[urgency]?.variant} {...p}>{URGENCY[urgency]?.label}</Badge>
export const KindBadge    = ({ kind, ...p }) => <Badge variant={KIND[kind]?.variant} {...p}>{KIND[kind]?.label ?? 'Team'}</Badge>
export const TaskBadge    = ({ status, ...p }) => <Badge variant={TASK[status]?.variant} {...p}>{TASK[status]?.label}</Badge>

/** What the ticket is about: a project, a product, or a general question. */
export function About({ about, className }) {
  const Icon = about?.type === 'PROJECT' ? FolderOpen : about ? Box : MessageCircleQuestion
  return (
    <span className={cn('inline-flex min-w-0 items-center gap-1.5', className)}>
      <Icon className="size-3.5 shrink-0 text-gray-400" />
      <span className="truncate">{about ? about.name : 'General question'}{about?.code && <span className="text-gray-400"> · {about.code}</span>}</span>
    </span>
  )
}

/** "14:05", "Yesterday 14:05", "3 Jan, 14:05" */
export function when(date, { time = true } = {}) {
  if (!date) return ''
  const d = new Date(date), t = format(d, 'HH:mm')
  if (isToday(d)) return time ? t : 'Today'
  if (isYesterday(d)) return time ? `Yesterday ${t}` : 'Yesterday'
  return format(d, `${isThisYear(d) ? 'd MMM' : 'd MMM yyyy'}${time ? ', HH:mm' : ''}`)
}

/** The day inside a sentence: "today", "yesterday", "5 Jan". */
export const day = (date) => when(date, { time: false }).replace(/^(Today|Yesterday)$/, s => s.toLowerCase())

/** Overlapping faces with "+2". */
export function People({ people, max = 3 }) {
  if (!people.length) return <span className="text-xs text-gray-400">Nobody yet</span>
  return (
    <span className="flex items-center" title={people.map(p => `${p.name} (${KIND[p.kind]?.label})`).join(', ')}>
      {people.slice(0, max).map((p, i) => <Avatar key={p.userId} name={p.name} src={p.avatar} size="xs" className={cn('ring-2 ring-white', i && '-ml-1.5')} />)}
      {people.length > max && <span className="-ml-1.5 flex size-6 items-center justify-center rounded-full bg-gray-100 text-[10px] font-semibold text-gray-600 ring-2 ring-white">+{people.length - max}</span>}
    </span>
  )
}

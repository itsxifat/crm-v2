'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { AlertTriangle, ClipboardList, LifeBuoy } from 'lucide-react'
import { format } from 'date-fns'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card'
import Button from '@/components/ui/Button'
import EmptyState from '@/components/ui/EmptyState'
import { FilteredList } from '@/components/ui/ListFilters'
import DateRange from '@/components/ui/DateRange'
import { PageLoader } from '@/components/ui/LoadingSpinner'
import PageHeader from '@/components/ui/PageHeader'
import { addRange } from '@/lib/dateRange'
import { cn } from '@/lib/utils'
import { PARTS } from '@/lib/tasks/score'
import { Facts, HowItWorks, thisPeriod } from './Performance'
import { PriorityBadge, Score, Stars, day, startDay, toneText } from './bits'
import { useLive } from './api'

/** The score of each of the last months as columns; the numbers are in the labels and the tooltip. */
function Months({ months }) {
  const [at, setAt] = useState(null)
  const scored = months.filter(m => m.score !== null), last = months.findLastIndex(m => m.score !== null)
  if (!scored.length) return <p className="py-10 text-center text-sm text-muted-foreground">No scored work in the last six months.</p>
  const name = (m, f = 'MMM') => format(new Date(new Date(m.month).getTime() + 86_400_000), f)
  return (
    <figure>
      <div className="relative ml-8 h-36">
        {[0, 50, 100].map(v => <div key={v} className="absolute inset-x-0 border-t border-gray-100" style={{ bottom: `${v}%` }}><span className="absolute -left-8 -translate-y-1/2 text-[11px] tabular-nums text-gray-400">{v}</span></div>)}
        <div className="absolute inset-0 grid grid-cols-6" onMouseLeave={() => setAt(null)}>
          {months.map((m, i) => (
            <button key={m.month} type="button" onMouseEnter={() => setAt(i)} onFocus={() => setAt(i)} onBlur={() => setAt(null)} aria-label={`${name(m, 'MMMM yyyy')}: ${m.score === null ? 'no scored work' : `${m.score}, from ${m.count} tasks`}`} className="relative flex h-full cursor-default items-end justify-center outline-none focus-visible:bg-gray-50">
              {m.score !== null && <span className={cn('w-6 rounded-t bg-brand transition-opacity', at !== null && at !== i && 'opacity-40')} style={{ height: `${Math.max(m.score, 1)}%` }} />}
              {m.score !== null && (i === last || at === i) && <span className="absolute text-xs font-medium tabular-nums text-gray-900" style={{ bottom: `calc(${m.score}% + 3px)` }}>{m.score}</span>}
            </button>
          ))}
        </div>
      </div>
      <div className="ml-8 mt-1.5 grid grid-cols-6 text-center text-[11px] text-muted-foreground">{months.map(m => <span key={m.month}>{name(m)}</span>)}</div>
      <figcaption className="mt-2 h-4 text-xs text-muted-foreground" aria-live="polite">{at !== null ? `${name(months[at], 'MMMM yyyy')}: ${months[at].score === null ? 'no scored work' : `${months[at].score} from ${months[at].count} ${months[at].count === 1 ? 'task' : 'tasks'}`}` : ''}</figcaption>
    </figure>
  )
}

/** One employee's performance; `id` is an employee id or "me". */
export default function PersonPerformance({ id }) {
  const params = useSearchParams(), from = params.get('startDate') ?? '', to = params.get('endDate') ?? ''
  const [range, setRange] = useState(from || to ? { from, to } : thisPeriod)
  const { data, error, loading, reload } = useLive(`/api/work/performance/${id}?${addRange(new URLSearchParams(), range)}`)
  if (error && !data) return <Card><EmptyState icon={AlertTriangle} title={error.message} action={<Button variant="outline" size="sm" href="/admin/tasks">Back to tasks</Button>} /></Card>
  if (!data) return <PageLoader />
  const { person, result: r, months, weights, from: start, work } = data.data, mine = data.mine
  return (
    <div className="space-y-5">
      <PageHeader back={mine && id === 'me' ? '/admin/tasks' : '/admin/tasks/performance'} backLabel={mine && id === 'me' ? 'Tasks' : 'Performance'} title={id === 'me' ? 'My score' : person.name} description={[person.role, person.department].filter(Boolean).join(', ') || undefined}
        actions={<><DateRange value={range} onChange={setRange} label="All time" align="right" />{id !== 'me' && <Button variant="outline" href={`/admin/tasks?${new URLSearchParams({ view: 'all', tab: 'TODO', person: person.userId })}`}>Open work</Button>}</>} />
      <div className={cn('space-y-5 transition-opacity', loading && 'opacity-60')}>
        <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
          <Card>
            <CardHeader><CardTitle>Score</CardTitle></CardHeader>
            <CardContent>
              <Score score={r.score} big />
              <p className="mt-1 text-[13px] text-muted-foreground">{r.count ? `From ${r.count} ${r.count === 1 ? 'task' : 'tasks'}${r.count < 3 ? ', too few to say much yet' : ''}` : start ? `No finished work yet. Work given from ${startDay(start)} counts` : 'Nothing was finished in this time'}</p>
              <dl className="mt-5 space-y-3">
                {Object.entries(PARTS).map(([k, p]) => (
                  <div key={k} title={p.hint}>
                    <div className="flex items-baseline justify-between text-[13px]"><dt className="text-gray-900">{p.label} <span className="text-muted-foreground">counts {weights[k]}%</span></dt><dd className={cn('tabular-nums', r.parts[k] === null ? 'text-gray-400' : 'font-medium text-gray-900')}>{r.parts[k] ?? 'Nothing yet'}</dd></div>
                    <div className="mt-1.5 h-2 rounded-full bg-brand-100">{r.parts[k] !== null && <div className="h-2 rounded-full bg-brand" style={{ width: `${r.parts[k]}%` }} />}</div>
                  </div>
                ))}
              </dl>
            </CardContent>
          </Card>
          <Card>
            <CardHeader><CardTitle>Score by month</CardTitle></CardHeader>
            <CardContent><Months months={months} /></CardContent>
          </Card>
        </div>
        <Facts items={[
          { label: 'Finished', value: r.done },
          { label: 'On time', value: r.onTime === null ? 'None due' : `${r.onTime}%`, sub: r.dated ? `of ${r.dated} with a deadline` : undefined },
          { label: 'Stars', value: r.stars ?? 'None yet', sub: r.rated ? `average of ${r.rated}` : undefined },
          { label: 'Sent back', value: r.sentBack },
          { label: 'Open now', value: r.open, sub: [r.lateNow && `${r.lateNow} late`, r.waiting && `${r.waiting} waiting for a check`].filter(Boolean).join(', ') || undefined },
        ]} />
        <Card className="overflow-hidden">
          <CardHeader className="pb-3"><CardTitle>The work behind it</CardTitle></CardHeader>
          {!work.length ? <EmptyState icon={ClipboardList} title="No scored work in this time" description="Finished tasks with stars or a deadline show up here." /> : (
            <FilteredList rows={work} text={w => [w.title, w.project?.name, w.project?.code, w.ticket?.number, w.ticket?.subject]} date={w => w.at} placeholder="Task, project, ticket…" dateLabel="Any day">{shown => (
              <ul className="divide-y divide-gray-100">
                {shown.map(w => (
                  <li key={w.kind + w.id} className="relative flex flex-col gap-2 px-5 py-3.5 transition-colors hover:bg-gray-50/70 md:flex-row md:items-center md:gap-4">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2"><Link href={w.href} className="text-sm font-medium text-gray-900 outline-none after:absolute after:inset-0 focus-visible:underline">{w.title}</Link>{(w.priority === 'HIGH' || w.priority === 'URGENT') && <PriorityBadge priority={w.priority} />}</div>
                      <p className="mt-0.5 flex items-center gap-1.5 text-[13px] text-muted-foreground">{w.ticket && <LifeBuoy className="size-3.5 text-gray-400" />}<span className="truncate">{w.ticket ? `${w.ticket.number} · ${w.ticket.subject}` : w.project?.name ?? 'General task'}</span></p>
                    </div>
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px] md:shrink-0">
                      <span className="text-muted-foreground md:w-44">{w.open ? <span className="font-medium text-red-600">{w.lateDays === 1 ? '1 day late' : `${w.lateDays} days late`}, not handed in</span> : [`Done ${day(w.at)}`, w.parts.deadline !== null && (w.lateDays ? `${w.lateDays} ${w.lateDays === 1 ? 'day' : 'days'} late` : 'on time')].filter(Boolean).join(', ')}</span>
                      <span className="text-muted-foreground md:w-24">{w.returns ? `Sent back ${w.returns === 1 ? 'once' : `${w.returns} times`}` : ''}</span>
                      <span className="md:w-24">{w.rating ? <Stars value={w.rating} size="size-3.5" /> : ''}</span>
                      <span className={cn('w-8 text-right text-sm font-semibold tabular-nums', toneText(w.score))}>{w.score}</span>
                    </div>
                  </li>
                ))}
              </ul>
            )}</FilteredList>
          )}
        </Card>
        <HowItWorks weights={weights} from={start} />
      </div>
    </div>
  )
}

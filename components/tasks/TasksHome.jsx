'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import toast from 'react-hot-toast'
import { AlertTriangle, ClipboardCheck, ClipboardList, LifeBuoy, ListChecks, Plus, TrendingUp, User, Users } from 'lucide-react'
import { Card } from '@/components/ui/Card'
import Button from '@/components/ui/Button'
import EmptyState from '@/components/ui/EmptyState'
import FilterSelect from '@/components/ui/FilterSelect'
import ListFilters, { NoMatches } from '@/components/ui/ListFilters'
import LoadingSpinner from '@/components/ui/LoadingSpinner'
import PageHeader from '@/components/ui/PageHeader'
import Pagination from '@/components/ui/Pagination'
import Tabs from '@/components/ui/Tabs'
import { NO_RANGE, addRange } from '@/lib/dateRange'
import { cn } from '@/lib/utils'
import { PRIORITIES, PRIORITY, SORTS } from '@/lib/tasks/constants'
import { KIND } from '@/lib/support/constants'
import TaskForm from './TaskForm'
import { Person, PriorityBadge, Stars, StateBadge, day, dueWords } from './bits'
import { call, useLive } from './api'

const EMPTY = {
  TODO:  { mine: ['Nothing to do', 'Tasks and ticket work given to you show up here.'], other: ['Nothing open', 'Press Assign task to give someone work.'] },
  LATE:  { mine: ['Nothing is late'], other: ['Nothing is late'] },
  CHECK: { mine: ['Nothing waits for a check'], other: ['Nothing to check', 'Work that was handed in, asked more time for or declined shows up here.'] },
  DONE:  { mine: ['Nothing finished yet'], other: ['Nothing finished yet'] },
  ALL:   { mine: ['No work yet'], other: ['No work yet'] },
}

function Row({ r, showPerson, onRate }) {
  const done = r.status === 'COMPLETED', off = done || r.status === 'CANCELLED'
  const about = r.ticket ? `${r.ticket.number} · ${r.kind === 'WATCH' ? '' : `${r.ticket.subject} · `}${r.ticket.client}` : [r.project?.name, r.project?.code].filter(Boolean).join(' · ')
  return (
    <li className="relative flex flex-col gap-2 px-4 py-3.5 transition-colors hover:bg-gray-50/70 md:flex-row md:items-center md:gap-4">
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <Link href={r.href} className={cn('min-w-0 text-sm font-medium outline-none after:absolute after:inset-0 focus-visible:underline', off ? 'text-gray-500' : 'text-gray-900')}>{r.title}</Link>
          {(r.priority === 'HIGH' || r.priority === 'URGENT') && !off && <PriorityBadge priority={r.priority} />}
        </div>
        <p className="mt-0.5 flex min-w-0 items-center gap-1.5 text-[13px] text-muted-foreground">
          {r.ticket && <LifeBuoy className="size-3.5 shrink-0 text-gray-400" aria-label="Support ticket" />}
          <span className="truncate">{about || 'General task'}</span>
          {r.steps && <span className="inline-flex shrink-0 items-center gap-1 tabular-nums"><ListChecks className="size-3.5 text-gray-400" /> {r.steps.done}/{r.steps.total}</span>}
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 md:shrink-0 md:flex-nowrap">
        {showPerson && <span className="md:w-40"><Person person={r.person} sub={r.person && r.person.kind !== 'EMPLOYEE' ? KIND[r.person.kind]?.label : null} /></span>}
        <span className={cn('text-[13px] tabular-nums md:w-28', r.late ? 'font-medium text-red-600' : 'text-muted-foreground')}>
          {done ? `Done ${day(r.doneAt)}` : r.status === 'IN_REVIEW' && r.handedAt ? `Handed in ${day(r.handedAt)}` : r.status === 'CANCELLED' ? '' : r.kind === 'WATCH' ? 'No deadline' : dueWords(r.due, r.dueHasTime, { late: r.late })}
        </span>
        <span className="relative z-10 flex md:w-32 md:justify-end">
          {done && r.rating ? <Stars value={r.rating} /> : done && r.canRate
            ? (r.kind === 'TICKET' ? <QuickStars onRate={(n) => onRate(r, n)} /> : <Link href={r.href} className="text-[13px] font-medium text-gray-900 underline underline-offset-4">Give stars</Link>)
            : <StateBadge row={r} />}
        </span>
      </div>
    </li>
  )
}

/** Stars for finished ticket work, straight from the list: it has no page of its own. */
function QuickStars({ onRate }) {
  const [busy, setBusy] = useState(false)
  return (
    <span className="inline-flex" role="group" aria-label="Give stars">
      {[1, 2, 3, 4, 5].map(n => <button key={n} type="button" disabled={busy} aria-label={`${n} ${n === 1 ? 'star' : 'stars'}`} title={`Give ${n} ${n === 1 ? 'star' : 'stars'}`} onClick={async () => { setBusy(true); await onRate(n); setBusy(false) }} className="group px-px text-gray-300 outline-none transition-colors hover:text-amber-400 focus-visible:text-amber-500 [&:has(~button:hover)]:text-amber-400">★</button>)}
    </span>
  )
}

/** The task panel: what I have to do, what I gave, and (for managers) everybody's work. */
export default function TasksHome() {
  const params = useSearchParams(), router = useRouter(), path = usePathname()
  const old = params.get('task')                        // links from notifications and the phone app
  const [view, setView]     = useState(params.get('view') || '')
  const [tab, setTab]       = useState(params.get('tab') || 'TODO')
  const [search, setSearch] = useState('')
  const [range, setRange]   = useState(NO_RANGE)
  const [f, setF]           = useState({ person: params.get('person') || '', project: params.get('project') || '', priority: '', kind: '', sort: '' })
  const [page, setPage]     = useState(1)
  const [form, setForm]     = useState(false)
  const ask = params.get('new') === '1'                // "Assign task" in the menu, also while this page is open
  useEffect(() => { if (old) router.replace(`/admin/tasks/${old}`) }, [old, router])
  useEffect(() => { setPage(1) }, [view, tab, search, range, f])
  useEffect(() => {
    if (!ask) return
    setForm(true)
    window.history.replaceState(null, '', path)         // so the same link works again once the form is closed
  }, [ask, path])

  const q = addRange(new URLSearchParams({ tab, page: String(page) }), range)
  if (view) q.set('view', view)
  if (search.trim()) q.set('search', search.trim())
  for (const [k, v] of Object.entries(f)) if (v) q.set(k, v)
  const { data, error, loading, reload } = useLive(`/api/work?${q}`, { every: 60_000 })
  if (old) return <LoadingSpinner className="py-24" />

  const now = data?.view ?? view, rows = data?.data ?? [], mine = now === 'mine'
  const filtered = !!(search.trim() || range.from || range.to || f.person || f.project || f.priority || f.kind)
  const clear = () => { setSearch(''); setRange(NO_RANGE); setF(x => ({ person: '', project: '', priority: '', kind: '', sort: x.sort })) }
  const keep  = (v, t) => window.history.replaceState(null, '', `${path}?${new URLSearchParams({ view: v, tab: t })}`)
  const pickView = (v) => { setView(v); const t = v === 'given' && tab === 'TODO' && data?.views.given ? 'CHECK' : tab; setTab(t); setF(x => ({ ...x, person: '', project: '' })); keep(v, t) }
  const pickTab  = (t) => { setTab(t); keep(now || 'mine', t) }
  const pick = (k) => (v) => setF(x => ({ ...x, [k]: !v || v === 'ANY' ? '' : v }))
  const [title, description] = EMPTY[tab]?.[mine ? 'mine' : 'other'] ?? ['Nothing here']

  async function rate(r, rating) {
    try { await call(`/api/support/tasks/${r.id}`, { method: 'PATCH', body: { rating } }); toast.success('Thanks, the stars count in their score'); await reload() } catch (err) { toast.error(err.message) }
  }

  return (
    <div className="space-y-5">
      <PageHeader title="Tasks" description="Tasks and ticket work in one place"
        actions={data && <>
          <Button variant="outline" href={data.can.performance ? '/admin/tasks/performance' : '/admin/tasks/performance/me'}><TrendingUp /> {data.can.performance ? 'Performance' : 'My score'}</Button>
          {data.can.create && <Button onClick={() => setForm(true)}><Plus /> {data.can.give ? 'Assign task' : 'New task'}</Button>}
        </>} />

      {data && (data.views.all !== null || data.views.given > 0) && (
        <Tabs value={now} onChange={pickView} tabs={[
          { value: 'mine', label: 'My work', icon: User, count: data.views.mine || undefined },
          { value: 'given', label: 'Given by me', icon: ClipboardCheck, count: data.views.given || undefined },
          data.views.all !== null && { value: 'all', label: 'Everyone', icon: Users },
        ]} />
      )}
      <Tabs variant="underline" value={tab} onChange={pickTab} tabs={[['TODO', 'To do'], ['LATE', 'Late'], ['CHECK', mine ? 'Waiting for check' : 'To check'], ['DONE', 'Done'], ['ALL', 'All']].map(([value, label]) => ({ value, label, count: data?.counts[value] }))} />

      <ListFilters search={search} onSearch={setSearch} debounceMs={300} placeholder={mine ? 'Task, project, ticket…' : 'Task, person, project…'} range={range} onRange={setRange} dateLabel="Due any day">
        {!mine && (data?.options.people.length > 1 || f.person) && <FilterSelect value={f.person || 'ANY'} onChange={pick('person')} className="w-44" options={[{ value: 'ANY', label: 'Anyone' }, ...(data?.options.people ?? []).map(p => ({ value: p.id, label: p.name })), { value: 'none', label: 'Nobody yet' }]} />}
        {(data?.options.projects.length > 0 || f.project) && <FilterSelect value={f.project || 'ANY'} onChange={pick('project')} className="w-44" options={[{ value: 'ANY', label: 'Any project' }, ...(data?.options.projects ?? []).map(p => ({ value: p.id, label: p.name })), { value: 'none', label: 'General, no project' }]} />}
        <FilterSelect value={f.priority || 'ANY'} onChange={pick('priority')} className="w-36" options={[{ value: 'ANY', label: 'Any priority' }, ...[...PRIORITIES].reverse().map(p => ({ value: p, label: PRIORITY[p].label }))]} />
        <FilterSelect value={f.kind || 'ANY'} onChange={pick('kind')} className="w-44" options={[{ value: 'ANY', label: 'Tasks and tickets' }, { value: 'TASK', label: 'Tasks only' }, { value: 'TICKET', label: 'Tickets only' }]} />
        <FilterSelect value={f.sort || 'ANY'} onChange={pick('sort')} className="w-36" options={[{ value: 'ANY', label: tab === 'DONE' ? 'Last finished' : tab === 'ALL' ? 'Newest first' : 'Deadline first' }, ...Object.entries(SORTS).filter(([k]) => !(k === 'due' && !['DONE', 'ALL'].includes(tab)) && !(k === 'recent' && tab === 'ALL')).map(([value, label]) => ({ value, label: `By ${label.toLowerCase()}` }))]} />
      </ListFilters>

      <Card className={cn('overflow-hidden transition-opacity', loading && data && 'opacity-60')}>
        {error && !data ? <EmptyState icon={AlertTriangle} title={error.message} action={<Button variant="outline" size="sm" onClick={reload}>Try again</Button>} />
          : !data ? <LoadingSpinner className="py-16" />
          : !rows.length ? (filtered ? <NoMatches onClear={clear} /> : <EmptyState icon={ClipboardList} title={title} description={description} action={tab === 'TODO' && data.can.create ? <Button variant="outline" size="sm" onClick={() => setForm(true)}><Plus /> {data.can.give ? 'Assign task' : 'New task'}</Button> : undefined} />)
          : <ul className="divide-y divide-gray-100">{rows.map(r => <Row key={`${r.kind}${r.id}`} r={r} showPerson={!mine} onRate={rate} />)}</ul>}
      </Card>
      {data && <Pagination meta={data.meta} onChange={setPage} />}
      <TaskForm open={form && !!data?.can.create} onOpenChange={setForm} can={data?.can} onSaved={(made) => { if (made.length === 1) router.push(`/admin/tasks/${made[0].id}`); else { pickView('given'); reload() } }} />
    </div>
  )
}

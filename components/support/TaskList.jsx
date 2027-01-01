'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import toast from 'react-hot-toast'
import { AlertTriangle, ListChecks } from 'lucide-react'
import { Card } from '@/components/ui/Card'
import Tabs from '@/components/ui/Tabs'
import EmptyState from '@/components/ui/EmptyState'
import FilterSelect from '@/components/ui/FilterSelect'
import ListFilters, { NoMatches } from '@/components/ui/ListFilters'
import LoadingSpinner from '@/components/ui/LoadingSpinner'
import Pagination from '@/components/ui/Pagination'
import Select from '@/components/ui/Select'
import { NO_RANGE, addRange } from '@/lib/dateRange'
import { cn } from '@/lib/utils'
import { KIND, TASK, TASK_STATUSES } from '@/lib/support/constants'
import { TaskBadge, UrgencyBadge, day } from './bits'
import { call, useLive } from './api'

export const isLate = (t) => t.status !== 'DONE' && !!t.dueDate && new Date(t.dueDate) < new Date()

/** Work given on tickets, soonest due first. `mine` shows only this person's own. */
export default function TaskList({ base, mine = false }) {
  const [status, setStatus] = useState('ACTIVE')
  const [search, setSearch] = useState('')
  const [range, setRange]   = useState(NO_RANGE)
  const [who, setWho]       = useState('ALL')
  const [page, setPage]     = useState(1)
  const [saving, setSaving] = useState(null)
  useEffect(() => { setPage(1) }, [status, search, range, who])

  const params = addRange(new URLSearchParams({ status, page: String(page) }), range)
  if (search.trim()) params.set('search', search.trim())
  if (mine || who === 'me') params.set('who', 'me')
  const { data, error, loading, reload } = useLive(`/api/support/tasks?${params}`, { every: 60_000 })
  const rows = data?.data ?? []
  const filtered = !!(search.trim() || range.from || range.to || who !== 'ALL')

  async function move(task, to) {
    setSaving(task.id)
    try { await call(`/api/support/tasks/${task.id}`, { method: 'PATCH', body: { status: to } }); await reload() }
    catch (err) { toast.error(err.message) } finally { setSaving(null) }
  }

  return (
    <div className="space-y-4">
      <Tabs variant="underline" value={status} onChange={setStatus} tabs={[['ACTIVE', 'To do'], ['LATE', 'Late'], ['DONE', 'Done'], ['ALL', 'All']].map(([value, label]) => ({ value, label, count: data?.counts?.[value] }))} />
      <ListFilters search={search} onSearch={setSearch} debounceMs={300} placeholder={mine ? 'Work, ticket…' : 'Work, person, ticket…'} range={range} onRange={setRange} dateLabel="Due any day">
        {!mine && <FilterSelect value={who} onChange={v => setWho(v ?? 'ALL')} className="w-40" options={[{ value: 'ALL', label: 'Everyone\'s work' }, { value: 'me', label: 'My work' }]} />}
      </ListFilters>
      <Card className={cn('overflow-hidden transition-opacity', loading && data && 'opacity-60')}>
        {error && !data ? <EmptyState icon={AlertTriangle} title={error.message} action={<button type="button" onClick={reload} className="text-sm font-medium underline underline-offset-4">Try again</button>} />
          : !data ? <LoadingSpinner className="py-16" />
          : !rows.length ? (filtered ? <NoMatches onClear={() => { setSearch(''); setRange(NO_RANGE); setWho('ALL') }} /> : <EmptyState icon={ListChecks} title={status === 'LATE' ? 'Nothing is late' : status === 'DONE' ? 'Nothing finished yet' : 'No work here'} description={mine ? 'Work you are given on a ticket shows up here.' : 'Open a ticket and press Assign to give someone work.'} />)
          : (
            <ul className="divide-y divide-gray-100">
              {rows.map(t => (
                <li key={t.id} className="flex flex-col gap-2 px-4 py-3.5 md:flex-row md:items-center md:gap-4">
                  <div className="min-w-0 flex-1">
                    <p className={cn('text-sm font-medium', t.status === 'DONE' ? 'text-gray-500 line-through' : 'text-gray-900')}>{t.title}</p>
                    {t.ticket && <Link href={`${base}/${t.ticket.id}`} className="mt-0.5 block truncate text-[13px] text-muted-foreground hover:text-gray-900 hover:underline">{t.ticket.number} · {t.ticket.subject} · {t.ticket.client.name}</Link>}
                  </div>
                  <div className="flex flex-wrap items-center gap-3 md:shrink-0">
                    {t.ticket && <UrgencyBadge urgency={t.ticket.urgency} />}
                    {!mine && <span className="text-[13px] text-gray-700 md:w-40 md:truncate" title={t.person.kind ? KIND[t.person.kind].label : undefined}>{t.person.name}</span>}
                    <span className={cn('text-xs tabular-nums md:w-24', isLate(t) ? 'font-medium text-red-600' : 'text-muted-foreground')}>{t.status === 'DONE' ? `Done ${day(t.doneAt)}` : t.dueDate ? `Due ${day(t.dueDate)}` : 'No date'}</span>
                    {t.mine ? <Select size="sm" value={t.status} disabled={saving === t.id} onChange={v => v && v !== t.status && move(t, v)} options={TASK_STATUSES.map(s => ({ value: s, label: TASK[s].label }))} className="w-36" /> : <span className="md:w-36"><TaskBadge status={t.status} /></span>}
                  </div>
                </li>
              ))}
            </ul>
          )}
      </Card>
      {data && <Pagination meta={data.meta} onChange={setPage} />}
    </div>
  )
}

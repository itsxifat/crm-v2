'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { AlertTriangle, CheckSquare, LifeBuoy, X } from 'lucide-react'
import { Card } from '@/components/ui/Card'
import Tabs from '@/components/ui/Tabs'
import EmptyState from '@/components/ui/EmptyState'
import FilterSelect from '@/components/ui/FilterSelect'
import ListFilters, { NoMatches } from '@/components/ui/ListFilters'
import LoadingSpinner from '@/components/ui/LoadingSpinner'
import Pagination from '@/components/ui/Pagination'
import { NO_RANGE, addRange } from '@/lib/dateRange'
import { cn } from '@/lib/utils'
import { STATUS, URGENCIES, URGENCY } from '@/lib/support/constants'
import { About, People, StatusBadge, UrgencyBadge, when } from './bits'
import { useLive } from './api'

const TABS = [['ACTIVE', 'Not resolved'], ['OPEN', STATUS.OPEN.label], ['IN_PROGRESS', STATUS.IN_PROGRESS.label], ['WAITING', STATUS.WAITING.label], ['RESOLVED', STATUS.RESOLVED.label], ['ALL', 'All']]

/**
 * The team's tickets, in the admin, freelancer and supplier panels. The API only returns
 * the ones this person may open. `only` limits it to a project or customer:
 * { key: 'projectId' | 'clientId', id, name }.
 */
export default function TicketList({ base, partner = false, only = null, onClearOnly }) {
  const [status, setStatus]   = useState('ACTIVE')
  const [search, setSearch]   = useState('')
  const [range, setRange]     = useState(NO_RANGE)
  const [urgency, setUrgency] = useState('ALL')
  const [who, setWho]         = useState('ALL')
  const [sort, setSort]       = useState('AUTO')
  const [page, setPage]       = useState(1)
  useEffect(() => { setPage(1) }, [status, search, range, urgency, who, sort, only?.id])

  const params = addRange(new URLSearchParams({ status, page: String(page) }), range)
  if (search.trim())     params.set('search', search.trim())
  if (urgency !== 'ALL') params.set('urgency', urgency)
  if (who !== 'ALL')     params.set('who', who)
  if (sort !== 'AUTO')   params.set('sort', sort)
  if (only)              params.set(only.key, only.id)
  const { data, error, loading, reload } = useLive(`/api/support/tickets?${params}`, { every: 30_000 })

  const filtered = !!(search.trim() || range.from || range.to || urgency !== 'ALL' || who !== 'ALL')
  const clear = () => { setSearch(''); setRange(NO_RANGE); setUrgency('ALL'); setWho('ALL') }
  const rows = data?.data ?? []

  return (
    <div className="space-y-4">
      <Tabs variant="underline" value={status} onChange={setStatus} tabs={TABS.map(([value, label]) => ({ value, label, count: data?.counts?.[value] }))} />
      <ListFilters search={search} onSearch={setSearch} debounceMs={300} placeholder={partner ? 'Ticket, project…' : 'Ticket, customer, project…'} range={range} onRange={setRange} dateLabel="Opened any day">
        <FilterSelect value={urgency} onChange={v => setUrgency(v ?? 'ALL')} className="w-36" options={[{ value: 'ALL', label: 'Any urgency' }, ...[...URGENCIES].reverse().map(u => ({ value: u, label: URGENCY[u].label }))]} />
        {!partner && <FilterSelect value={who} onChange={v => setWho(v ?? 'ALL')} className="w-40" options={[{ value: 'ALL', label: 'Anyone' }, { value: 'me', label: 'I am on it' }, { value: 'none', label: 'Nobody assigned' }]} />}
        <FilterSelect value={sort} onChange={v => setSort(v ?? 'AUTO')} className="w-44" options={[{ value: 'AUTO', label: 'Usual order' }, { value: 'urgent', label: 'Most urgent first' }, { value: 'recent', label: 'Latest message first' }, { value: 'oldest', label: 'Oldest first' }]} />
        {only && (
          <span className="inline-flex h-9 max-w-full items-center gap-1.5 rounded-lg bg-gray-100 pl-3 pr-1.5 text-[13px] text-gray-900">
            <span className="truncate">Only {only.name}</span>
            <button type="button" onClick={onClearOnly} aria-label="Show every ticket" className="inline-flex size-6 items-center justify-center rounded-md text-gray-500 hover:bg-gray-200"><X className="size-3.5" /></button>
          </span>
        )}
      </ListFilters>

      <Card className={cn('overflow-hidden transition-opacity', loading && data && 'opacity-60')}>
        {error && !data ? <EmptyState icon={AlertTriangle} title={error.message} action={<button type="button" onClick={reload} className="text-sm font-medium underline underline-offset-4">Try again</button>} />
          : !data ? <LoadingSpinner className="py-16" />
          : !rows.length ? (filtered ? <NoMatches onClear={clear} /> : <EmptyState icon={LifeBuoy} title={status === 'ACTIVE' ? 'Nothing to solve' : 'No tickets here'} description={partner ? 'Tickets we add you to show up here.' : 'Customers open tickets from their panel; they show up here.'} />)
          : (
            <ul className="divide-y divide-gray-100">
              {rows.map(t => (
                <li key={t.id}>
                  <Link href={`${base}/${t.id}`} className="flex flex-col gap-2 px-4 py-3.5 outline-none transition-colors hover:bg-gray-50/70 focus-visible:bg-gray-50 md:flex-row md:items-center md:gap-4">
                    <div className="flex min-w-0 flex-1 items-start gap-3">
                      <span className={cn('mt-2 size-2 shrink-0 rounded-full', t.unread ? 'bg-blue-500' : 'bg-transparent')} title={t.unread ? 'Something new' : undefined} />
                      <div className="min-w-0 flex-1">
                        <p className={cn('truncate text-sm text-gray-900', t.unread ? 'font-semibold' : 'font-medium')}>{t.subject}</p>
                        <p className="mt-0.5 flex min-w-0 flex-wrap items-center gap-x-2 text-[13px] text-muted-foreground">
                          <span className="tabular-nums">{t.number}</span><span className="truncate">{t.client.name}</span><About about={t.about} className="max-w-full" />
                        </p>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 pl-5 md:shrink-0 md:flex-nowrap md:gap-3 md:pl-0">
                      {t.work.total > 0 && <span className={cn('inline-flex items-center gap-1 text-xs tabular-nums', t.work.late ? 'text-red-600' : 'text-muted-foreground')} title={`${t.work.done} of ${t.work.total} tasks done${t.work.late ? ', something is late' : ''}`}><CheckSquare className="size-3.5" />{t.work.done}/{t.work.total}</span>}
                      <UrgencyBadge urgency={t.urgency} />
                      <StatusBadge status={t.status} />
                      <span className="md:w-20"><People people={t.people} /></span>
                      <span className={cn('ml-auto text-right text-xs tabular-nums md:w-28', t.needsAnswer ? 'font-medium text-gray-900' : 'text-muted-foreground')}>
                        {when(t.lastMessageAt)}{t.needsAnswer && <span className="block font-normal text-amber-700">Waiting for us</span>}
                      </span>
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          )}
      </Card>
      {data && <Pagination meta={data.meta} onChange={setPage} />}
    </div>
  )
}

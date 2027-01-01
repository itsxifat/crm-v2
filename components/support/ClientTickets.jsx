'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { AlertTriangle, LifeBuoy, Plus } from 'lucide-react'
import { Card } from '@/components/ui/Card'
import Button from '@/components/ui/Button'
import EmptyState from '@/components/ui/EmptyState'
import ListFilters, { NoMatches } from '@/components/ui/ListFilters'
import LoadingSpinner from '@/components/ui/LoadingSpinner'
import PageHeader from '@/components/ui/PageHeader'
import Pagination from '@/components/ui/Pagination'
import Tabs from '@/components/ui/Tabs'
import { NO_RANGE, addRange } from '@/lib/dateRange'
import { cn } from '@/lib/utils'
import { About, StatusBadge, UrgencyBadge, when } from './bits'
import { useLive } from './api'


export function ClientTicketRows({ rows }) {
  return (
    <ul className="divide-y divide-gray-100">
      {rows.map(t => (
        <li key={t.id}>
          <Link href={`/client/support/${t.id}`} className="flex flex-col gap-2 px-4 py-3.5 outline-none transition-colors hover:bg-gray-50/70 focus-visible:bg-gray-50 sm:flex-row sm:items-center sm:gap-4">
            <div className="flex min-w-0 flex-1 items-start gap-3">
              <span className={cn('mt-2 size-2 shrink-0 rounded-full', t.unread ? 'bg-blue-500' : 'bg-transparent')} title={t.unread ? 'New reply' : undefined} />
              <div className="min-w-0 flex-1">
                <p className={cn('truncate text-sm text-gray-900', t.unread ? 'font-semibold' : 'font-medium')}>{t.subject}</p>
                <p className="mt-0.5 flex min-w-0 flex-wrap items-center gap-x-2 text-[13px] text-muted-foreground"><span className="tabular-nums">{t.number}</span><About about={t.about} className="max-w-full" /></p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 pl-5 sm:shrink-0 sm:gap-3 sm:pl-0">
              <UrgencyBadge urgency={t.urgency} />
              <StatusBadge status={t.status} client />
              <span className="ml-auto text-right text-xs tabular-nums text-muted-foreground sm:w-28">{when(t.lastMessageAt)}</span>
            </div>
          </Link>
        </li>
      ))}
    </ul>
  )
}

/** The customer's tickets. */
export default function ClientTickets() {
  const [status, setStatus] = useState('ALL')
  const [search, setSearch] = useState('')
  const [range, setRange]   = useState(NO_RANGE)
  const [page, setPage]     = useState(1)
  useEffect(() => { setPage(1) }, [status, search, range])

  const params = addRange(new URLSearchParams({ status, page: String(page) }), range)
  if (search.trim()) params.set('search', search.trim())
  const { data, error, loading, reload } = useLive(`/api/client/tickets?${params}`, { every: 30_000 })
  const filtered = !!(search.trim() || range.from || range.to)
  const open = <Button href="/client/support/new"><Plus /> New ticket</Button>

  return (
    <div className="space-y-6">
      <PageHeader title="Support" description="Ask us anything about your projects and products" actions={open} />
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-3">
          <Tabs value={status} onChange={setStatus} tabs={[['ALL', 'All'], ['ACTIVE', 'Open'], ['RESOLVED', 'Resolved']].map(([value, label]) => ({ value, label, count: data?.counts?.[value] }))} />
          <ListFilters search={search} onSearch={setSearch} debounceMs={300} placeholder="Ticket, subject, project…" range={range} onRange={setRange} dateLabel="Opened any day" className="w-full sm:w-auto" />
        </div>
        <Card className={cn('overflow-hidden transition-opacity', loading && data && 'opacity-60')}>
          {error && !data ? <EmptyState icon={AlertTriangle} title={error.message} action={<Button variant="outline" size="sm" onClick={reload}>Try again</Button>} />
            : !data ? <LoadingSpinner className="py-16" />
            : data.data.length ? <ClientTicketRows rows={data.data} />
            : filtered ? <NoMatches onClear={() => { setSearch(''); setRange(NO_RANGE) }} />
            : <EmptyState icon={LifeBuoy} title={status === 'RESOLVED' ? 'Nothing resolved yet' : 'No tickets'} description="Something not working, or a question? Open a ticket and we answer here." action={open} />}
        </Card>
        {data && <Pagination meta={data.meta} onChange={setPage} />}
      </div>
    </div>
  )
}

'use client'

import { useState } from 'react'
import PageHeader from '@/components/ui/PageHeader'
import Tabs from '@/components/ui/Tabs'
import { Card } from '@/components/ui/Card'
import SearchInput from '@/components/ui/SearchInput'
import FilterSelect from '@/components/ui/FilterSelect'
import { inputClass } from '@/components/ui/Input'
import { cn } from '@/lib/utils'
import CallLogList from '@/components/telephony/CallLogList'

const DIRECTIONS = [
  { value: 'inbound', label: 'Incoming' },
  { value: 'outbound', label: 'Outgoing' },
  { value: 'internal', label: 'Internal' },
]
const OUTCOMES = [
  { value: 'answered', label: 'Answered' },
  { value: 'missed', label: 'Missed' },
  { value: 'unanswered', label: 'Not answered (outgoing)' },
]

// Call logs: every call through Envo, with who it was with, who took it, its recording
// and notes (lib/telephony/calllog.js). "All calls" needs calls.view; everyone with a
// phone sees their own.
export default function CallsPage() {
  const [scope, setScope] = useState('mine')
  const [meta, setMeta] = useState(null)
  const [q, setQ] = useState('')
  const [direction, setDirection] = useState('')
  const [status, setStatus] = useState('')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const filters = { q, direction, status, from, to }
  const filtered = Object.values(filters).some(Boolean)

  return (
    <div className="space-y-6">
      <PageHeader title="Call logs" description="Calls through Envo, with their recordings and notes" />

      {meta?.canSeeAll && (
        <Tabs variant="underline" value={scope} onChange={setScope}
          tabs={[{ value: 'mine', label: 'My calls' }, { value: 'all', label: 'All calls' }]} />
      )}

      <div className="flex flex-wrap items-center gap-2">
        <SearchInput value={q} onChange={setQ} placeholder="Number, name or note…" className="w-full sm:w-72" />
        <FilterSelect value={direction} onChange={setDirection} options={DIRECTIONS} placeholder="All directions" className="w-full sm:w-44" />
        <FilterSelect value={status} onChange={setStatus} options={OUTCOMES} placeholder="Any outcome" className="w-full sm:w-56" />
        <div className="flex items-center gap-1.5">
          <input type="date" value={from} onChange={e => setFrom(e.target.value)} aria-label="From" className={cn(inputClass, 'h-9 w-auto')} />
          <span className="text-sm text-muted-foreground">to</span>
          <input type="date" value={to} onChange={e => setTo(e.target.value)} aria-label="To" className={cn(inputClass, 'h-9 w-auto')} />
        </div>
        {filtered && (
          <button type="button" onClick={() => { setQ(''); setDirection(''); setStatus(''); setFrom(''); setTo('') }}
            className="rounded-md px-2 py-1.5 text-[13px] text-muted-foreground hover:bg-gray-100 hover:text-gray-900">
            Clear
          </button>
        )}
        {meta && <span className="ml-auto text-[13px] text-muted-foreground tabular-nums">{meta.total} call{meta.total === 1 ? '' : 's'}</span>}
      </div>

      <Card className="overflow-hidden">
        <CallLogList
          where={{ scope }}
          filters={filters}
          limit={30}
          onMeta={setMeta}
          emptyText={filtered ? 'No calls match these filters.'
            : scope === 'all' ? 'No calls yet. They appear here within a minute of ending.'
              : meta && !meta.hasPhone ? 'You have no Envo extension, so no calls of your own. A Super Admin can give you one in Configuration → Calling.'
                : 'Calls you make or take in the CRM appear here.'}
        />
      </Card>
    </div>
  )
}

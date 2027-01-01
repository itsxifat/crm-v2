'use client'

import { useState } from 'react'
import { cn } from '@/lib/utils'
import { NO_RANGE, inRange } from '@/lib/dateRange'
import { codeIncludes } from '@/lib/searchMatch'
import SearchInput from '@/components/ui/SearchInput'
import DateRange from '@/components/ui/DateRange'

/** Every word typed must be somewhere in the row's texts; record numbers match without separators. */
export function rowMatches(values, search) {
  const q = String(search ?? '').trim().toLowerCase()
  if (!q) return true
  const list = values.flat(3).filter(v => v !== null && v !== undefined && v !== '').map(String)
  const all  = list.join(' \n ').toLowerCase()
  return q.split(/\s+/).every(w => all.includes(w)) || list.some(v => codeIncludes(v, q))
}

/**
 * Search and dates for a list that is already loaded in full.
 *   const list = useListFilter(rows, { text: r => [r.name, r.code], date: r => r.createdAt })
 *   <ListFilters {...list.bar} />   then render list.rows
 * Leave `date` out for rows without one: the bar then has the search only.
 * A list that loads page by page sends both to its API instead (ListFilters with own state).
 */
export function useListFilter(rows, { text, date }) {
  const [search, onSearch] = useState('')
  const [range, onRange]   = useState(NO_RANGE)
  const all      = rows ?? []
  const filtered = !!(search.trim() || range.from || range.to)
  const shown    = filtered ? all.filter(r => rowMatches(text(r), search) && (!date || inRange(date(r), range))) : all
  return { rows: shown, total: all.length, filtered, clear: () => { onSearch(''); onRange(NO_RANGE) }, bar: { search, onSearch, ...(date ? { range, onRange } : {}) } }
}

/** The bar above a list: search, dates, then whatever else the list filters by. */
export default function ListFilters({ search, onSearch, range, onRange, placeholder = 'Search…', dateLabel, size, debounceMs = 0, children, className }) {
  return (
    <div className={cn('flex flex-wrap items-center gap-2', className)}>
      {onSearch && <SearchInput value={search} onChange={onSearch} placeholder={placeholder} debounceMs={debounceMs} className="w-full sm:w-64" />}
      {onRange && <DateRange value={range} onChange={onRange} label={dateLabel} size={size} />}
      {children}
    </div>
  )
}

/** What a list says when the filters leave nothing. */
export function NoMatches({ onClear, className }) {
  return (
    <div className={cn('px-4 py-10 text-center', className)}>
      <p className="text-sm text-muted-foreground">Nothing matches these filters.</p>
      {onClear && <button type="button" onClick={onClear} className="mt-2 text-sm font-medium text-gray-900 underline-offset-4 hover:underline">Clear filters</button>}
    </div>
  )
}

/**
 * The same for a list in the middle of a page: the bar, then the list drawn with the rows left.
 *   <FilteredList rows={invoices} text={i => [i.number]} date={i => i.issueDate}>{shown => <Table>…</Table>}</FilteredList>
 */
export function FilteredList({ rows, text, date, placeholder, dateLabel, className = 'border-b border-gray-100 px-5 py-3', children }) {
  const list = useListFilter(rows, { text, date })
  return (
    <>
      {list.total > 0 && <ListFilters {...list.bar} placeholder={placeholder} dateLabel={dateLabel} className={className} />}
      {list.filtered && list.rows.length === 0 ? <NoMatches onClear={list.clear} /> : children(list.rows)}
    </>
  )
}

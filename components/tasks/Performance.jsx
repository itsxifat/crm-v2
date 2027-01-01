'use client'

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import toast from 'react-hot-toast'
import { AlertTriangle, ArrowDown, ArrowUp, ArrowUpDown, SlidersHorizontal, Users } from 'lucide-react'
import { Card } from '@/components/ui/Card'
import Button from '@/components/ui/Button'
import EmptyState from '@/components/ui/EmptyState'
import FilterSelect from '@/components/ui/FilterSelect'
import DatePicker from '@/components/ui/DatePicker'
import { Field, Input } from '@/components/ui/Input'
import ListFilters, { NoMatches, rowMatches } from '@/components/ui/ListFilters'
import LoadingSpinner from '@/components/ui/LoadingSpinner'
import Modal, { ModalFooter } from '@/components/ui/Modal'
import PageHeader from '@/components/ui/PageHeader'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/Table'
import { addRange, rangePresets } from '@/lib/dateRange'
import { cn } from '@/lib/utils'
import { DEFAULT_WEIGHTS, PARTS } from '@/lib/tasks/score'
import { Person, Score, Stars, startDay } from './bits'
import { call, useLive } from './api'

/** The period both performance pages open with. */
export const thisPeriod = () => { const { from, to } = rangePresets().find(p => p.label === 'Last 30 days'); return { from, to } }

export function HowItWorks({ weights = DEFAULT_WEIGHTS, from = null, className }) {
  return (
    <details className={cn('group rounded-xl border border-gray-200/80 bg-white px-5 py-3.5 text-sm shadow-xs', className)}>
      <summary className="cursor-pointer select-none font-medium text-gray-900">How the score is made</summary>
      <div className="mt-3 space-y-3 text-[13px] leading-relaxed text-gray-700">
        <dl className="space-y-1.5">{Object.entries(PARTS).map(([k, p]) => <div key={k} className="grid gap-x-3 sm:grid-cols-[11rem_1fr]"><dt className="font-medium text-gray-900">{p.label}, {weights[k]}%</dt><dd>{p.hint}</dd></div>)}</dl>
        <ul className="list-disc space-y-1 pl-4">
          {from && <li>Only work given on or after {startDay(from)} counts.</li>}
          <li>Every finished task and every finished piece of ticket work gets a score from 0 to 100. Someone&apos;s score is the average.</li>
          <li>Urgent work counts four times as much as low priority work, high three times, medium twice.</li>
          <li>Work that is past its deadline and not handed in counts as 0 until it is.</li>
          <li>A deadline that had already passed when the work was given is not held against anyone.</li>
          <li>Days on approved leave don&apos;t count as late. Work sent back is held against its new deadline.</li>
          <li>Not counted: work people give themselves, cancelled or declined tasks, and work still waiting for its check. If no stars were given, or there was no deadline, the other parts count for more.</li>
        </ul>
      </div>
    </details>
  )
}

const COLUMNS = [
  ['name', 'Employee', (r) => r.name.toLowerCase(), 1],
  ['score', 'Score', (r) => r.score ?? -1],
  ['done', 'Finished', (r) => r.done],
  ['onTime', 'On time', (r) => r.onTime ?? -1],
  ['stars', 'Stars', (r) => r.stars ?? -1],
  ['sentBack', 'Sent back', (r) => r.sentBack],
  ['open', 'Open now', (r) => r.open],
  ['lateNow', 'Late now', (r) => r.lateNow],
]

function Weights({ open, onOpenChange, value, from, onSaved }) {
  const [v, setV] = useState(value), [day, setDay] = useState(from), [busy, setBusy] = useState(false)
  useEffect(() => { if (open) { setV(value); setDay(from) } }, [open, value, from])
  const sum = Object.keys(PARTS).reduce((n, k) => n + (Number(v[k]) || 0), 0)
  async function save() {
    setBusy(true)
    try { await call('/api/work/performance', { method: 'PUT', body: { weights: Object.fromEntries(Object.keys(PARTS).map(k => [k, Number(v[k])])), from: day || null } }); toast.success('Saved. All scores are worked out again'); onOpenChange(false); onSaved() }
    catch (err) { toast.error(err.message) } finally { setBusy(false) }
  }
  return (
    <Modal open={open} onOpenChange={onOpenChange} title="What counts in the score" description="The three parts add up to 100. A change applies to past work too.">
      <div className="space-y-4">
        {Object.entries(PARTS).map(([k, p]) => <Field key={k} label={p.label} htmlFor={`w-${k}`} hint={p.hint}><Input id={`w-${k}`} type="number" min="0" max="100" value={v[k]} onChange={e => setV(x => ({ ...x, [k]: e.target.value }))} className="w-28" /></Field>)}
        <p className={cn('text-[13px]', sum === 100 ? 'text-muted-foreground' : 'text-red-600')}>Together {sum} of 100</p>
        <Field label="Count work from" hint="Work given before this day has no score. Empty counts everything." className="border-t border-gray-100 pt-4"><DatePicker value={day} onChange={setDay} placeholder="The beginning" /></Field>
      </div>
      <ModalFooter>
        <Button variant="ghost" className="sm:mr-auto" onClick={() => setV(DEFAULT_WEIGHTS)}>Use the usual</Button>
        <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
        <Button onClick={save} loading={busy} disabled={sum !== 100}>Save</Button>
      </ModalFooter>
    </Modal>
  )
}

const Fact = ({ label, value, sub }) => <div className="px-5 py-4"><p className="text-[13px] text-muted-foreground">{label}</p><p className="mt-1 text-2xl font-semibold tracking-tight text-gray-900">{value}</p>{sub && <p className="mt-0.5 text-xs text-muted-foreground">{sub}</p>}</div>
export const Facts = ({ items, className }) => <Card className={cn('grid grid-cols-2 divide-gray-100 max-lg:[&>*:nth-child(n+3)]:border-t max-lg:[&>*]:border-gray-100 lg:grid-flow-col lg:auto-cols-fr lg:grid-cols-none lg:divide-x', className)}>{items.filter(Boolean).map(i => <Fact key={i.label} {...i} />)}</Card>

/** Everybody's performance, for managers. */
export default function Performance() {
  const [range, setRange]   = useState(thisPeriod)
  const [search, setSearch] = useState('')
  const [dept, setDept]     = useState('')
  const [sort, setSort]     = useState({ by: 'score', dir: -1 })
  const [weights, setWeights] = useState(false)
  const { data, error, loading, reload } = useLive(`/api/work/performance?${addRange(new URLSearchParams(), range)}`)
  const rows = useMemo(() => {
    const [, , pick] = COLUMNS.find(c => c[0] === sort.by)
    return (data?.data ?? []).filter(r => (!dept || r.department === dept) && rowMatches([r.name, r.role, r.department], search))
      .sort((a, b) => { const x = pick(a), y = pick(b); return (x < y ? -1 : x > y ? 1 : 0) * sort.dir || a.name.localeCompare(b.name) })
  }, [data, dept, search, sort])
  const team = data?.team, query = addRange(new URLSearchParams(), range).toString()
  const byDate = range.from || range.to

  return (
    <div className="space-y-5">
      <PageHeader back="/admin/tasks" backLabel="Tasks" title="Performance" description={`How everyone does on their tasks and ticket work${data?.from ? `, counted from ${startDay(data.from)}` : ''}`}
        actions={data?.can.weights && <Button variant="outline" onClick={() => setWeights(true)}><SlidersHorizontal /> What counts</Button>} />
      <ListFilters search={search} onSearch={setSearch} placeholder="Name, role…" range={range} onRange={setRange} dateLabel="All time">
        {data?.departments.length > 1 && <FilterSelect value={dept || 'ANY'} onChange={v => setDept(!v || v === 'ANY' ? '' : v)} className="w-44" options={[{ value: 'ANY', label: 'All departments' }, ...data.departments.map(d => ({ value: d, label: d }))]} />}
      </ListFilters>
      {error && !data ? <Card><EmptyState icon={AlertTriangle} title={error.message} action={<Button variant="outline" size="sm" onClick={reload}>Try again</Button>} /></Card> : !data ? <LoadingSpinner className="py-24" /> : <>
        <Facts items={[
          { label: 'Everyone together', value: <Score score={team.score} big />, sub: team.count ? `from ${team.count} ${team.count === 1 ? 'task' : 'tasks'}` : 'Nothing finished in this time' },
          { label: 'Finished', value: team.done },
          { label: 'On time', value: team.onTime === null ? 'None due' : `${team.onTime}%`, sub: team.dated ? `of ${team.dated} with a deadline` : undefined },
          { label: 'Stars', value: team.stars ?? 'None yet', sub: team.rated ? `average of ${team.rated}` : undefined },
          { label: 'Late now', value: team.lateNow },
        ]} />
        <Card className={cn('overflow-hidden transition-opacity', loading && 'opacity-60')}>
          {!data.data.length ? <EmptyState icon={Users} title="There are no employees yet" /> : !rows.length ? <NoMatches onClear={() => { setSearch(''); setDept('') }} /> : (
            <Table>
              <TableHeader><TableRow>
                {COLUMNS.map(([k, label, , first]) => (
                  <TableHead key={k} className={cn(k !== 'name' && k !== 'score' && k !== 'stars' && 'text-right')} aria-sort={sort.by === k ? (sort.dir > 0 ? 'ascending' : 'descending') : undefined}>
                    <button type="button" onClick={() => setSort(s => ({ by: k, dir: s.by === k ? -s.dir : first ?? -1 }))} className="inline-flex items-center gap-1 outline-none hover:text-gray-900 focus-visible:underline">{label}{sort.by === k ? (sort.dir > 0 ? <ArrowUp className="size-3" /> : <ArrowDown className="size-3" />) : <ArrowUpDown className="size-3 opacity-40" />}</button>
                  </TableHead>
                ))}
              </TableRow></TableHeader>
              <TableBody>
                {rows.map(r => (
                  <TableRow key={r.employeeId} className="relative">
                    <TableCell><Link href={`/admin/tasks/performance/${r.employeeId}${query ? `?${query}` : ''}`} className="outline-none after:absolute after:inset-0 focus-visible:underline"><Person person={r} size="sm" sub={[r.role, r.department].filter(Boolean).join(', ')} /></Link></TableCell>
                    <TableCell className="whitespace-nowrap">
                      <Score score={r.score} />
                      {r.score !== null && <span className="block text-xs text-muted-foreground">from {r.count}{r.change ? <span className={r.change > 0 ? 'text-emerald-700' : 'text-red-700'} title="Compared with the same number of days before"> · {r.change > 0 ? '+' : '−'}{Math.abs(r.change)}</span> : ''}</span>}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{r.done}</TableCell>
                    <TableCell className="text-right tabular-nums">{r.onTime === null ? <span className="whitespace-nowrap text-gray-400">None due</span> : `${r.onTime}%`}</TableCell>
                    <TableCell className="whitespace-nowrap">{r.stars === null ? <span className="text-gray-400">None yet</span> : <span className="inline-flex items-center gap-1.5 tabular-nums"><Stars value={r.stars} size="size-3.5" /> {r.stars}</span>}</TableCell>
                    <TableCell className="text-right tabular-nums">{r.sentBack}</TableCell>
                    <TableCell className="text-right tabular-nums">{r.open}</TableCell>
                    <TableCell className={cn('text-right tabular-nums', r.lateNow && 'font-medium text-red-600')}>{r.lateNow}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </Card>
        {!byDate && <p className="text-[13px] text-muted-foreground">All time. Pick dates to see one period and how it compares with the one before.</p>}
        <HowItWorks weights={data.weights} from={data.from} />
        {data.can.weights && <Weights open={weights} onOpenChange={setWeights} value={data.weights} from={data.from} onSaved={reload} />}
      </>}
    </div>
  )
}

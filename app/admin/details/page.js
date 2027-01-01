'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import toast from 'react-hot-toast'
import { useSession } from 'next-auth/react'
import { ClipboardPen, Eye, Link2, Send, X } from 'lucide-react'
import PageHeader from '@/components/ui/PageHeader'
import Button from '@/components/ui/Button'
import Badge from '@/components/ui/Badge'
import Avatar from '@/components/ui/Avatar'
import Tabs from '@/components/ui/Tabs'
import Modal, { ModalFooter } from '@/components/ui/Modal'
import ActionMenu from '@/components/ui/ActionMenu'
import EmptyState from '@/components/ui/EmptyState'
import SearchInput from '@/components/ui/SearchInput'
import Pagination from '@/components/ui/Pagination'
import { PageLoader } from '@/components/ui/LoadingSpinner'
import { Card } from '@/components/ui/Card'
import { NativeSelect } from '@/components/ui/Input'
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from '@/components/ui/Table'
import { LinkProgress, copyDetailsLink, sendDetailsLinks } from '@/components/details/shared'
import DateRange from '@/components/ui/DateRange'
import { NO_RANGE, addRange } from '@/lib/dateRange'

const VIEWS = [['missing', 'Missing details'], ['payout', 'No payout details'], ['waiting', 'Waiting for reply'], ['complete', 'Complete'], ['all', 'Everyone']]
const KINDS = { EMPLOYEE: 'Employees', FREELANCER: 'Freelancers', AGENCY: 'Agencies' }
const PATHS = { EMPLOYEE: 'employees', FREELANCER: 'freelancers', AGENCY: 'agencies' }
const EMPTY = {
  missing:  ['Nobody has missing details', 'Everyone’s record is complete.'],
  payout:   ['Everyone has payout details', undefined],
  waiting:  ['No links are waiting', 'Links you send show here until they are filled in.'],
  complete: ['No complete records yet', undefined],
  all:      ['Nobody here', undefined],
}
const checkbox = 'size-4 cursor-pointer rounded border-gray-300 text-gray-900 focus:ring-ring disabled:cursor-not-allowed disabled:opacity-40'
const keyOf = (p) => `${p.kind}:${p.id}`
const count = (n) => `${n} ${n === 1 ? 'person' : 'people'}`

function Missing({ person }) {
  if (!person.missing.length) return <span className="text-[13px] text-muted-foreground">Nothing</span>
  const rest = person.missing.map((k, i) => [k, person.missingLabels[i]]).filter(([k]) => k !== 'payout').map(x => x[1])
  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
      {person.missing.includes('payout') && <Badge variant="danger">Payout details</Badge>}
      {rest.length > 0 && (
        <span className="text-[13px] text-gray-700" title={rest.join(', ')}>
          {rest.slice(0, 3).join(', ')}{rest.length > 3 && ` and ${rest.length - 3} more`}
        </span>
      )}
    </div>
  )
}

/** Who gets which message, then what happened. */
function SendDialog({ people, problems, onClose, onSent }) {
  const [sending, setSending] = useState(false)
  const [failed, setFailed] = useState(null)
  const reachable = people.filter(p => p.number)
  const groups = [
    [reachable.filter(p => p.missing.length), 'will be asked to fill in what is missing', problems.missing],
    [reachable.filter(p => !p.missing.length), 'have everything on file, and will be asked to check it', problems.update],
  ].filter(g => g[0].length)
  const unreachable = people.filter(p => !p.number)
  const ready = groups.filter(g => !g[2]).flatMap(g => g[0])

  async function send() {
    setSending(true)
    try {
      const { sent, results } = await sendDetailsLinks(ready)
      const bad = results.filter(r => !r.ok)
      if (sent) toast.success(`Sent to ${count(sent)}`)
      onSent()
      if (bad.length) setFailed(bad)
      else onClose()
    } catch (err) { toast.error(err.message) } finally { setSending(false) }
  }

  return (
    <Modal open onOpenChange={o => { if (!o && !sending) onClose() }} title={failed ? `Not sent to ${count(failed.length)}` : 'Send on WhatsApp'}>
      {failed ? (
        <ul className="divide-y divide-gray-100 rounded-lg border border-gray-200">
          {failed.map(r => <li key={`${r.kind}:${r.id}`} className="px-3 py-2.5 text-sm"><span className="font-medium text-gray-900">{r.name ?? 'Unknown'}</span><br /><span className="text-gray-600">{r.error}</span></li>)}
        </ul>
      ) : (
        <div className="space-y-4 text-sm text-gray-700">
          {groups.map(([list, what, problem]) => (
            <div key={what}>
              <p><span className="font-medium text-gray-900">{list.length === 1 ? list[0].name : count(list.length)}</span> {list.length === 1 ? what.replace(/^have/, 'has') : what}.</p>
              {list.length > 1 && <p className="mt-1 text-[13px] text-muted-foreground">{list.slice(0, 8).map(p => p.name).join(', ')}{list.length > 8 && ` and ${list.length - 8} more`}</p>}
              {problem && <p className="mt-1 text-[13px] text-red-600">{problem}</p>}
            </div>
          ))}
          {unreachable.length > 0 && (
            <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5 text-amber-900">
              No mobile number on file for {unreachable.slice(0, 8).map(p => p.name).join(', ')}{unreachable.length > 8 && ` and ${unreachable.length - 8} more`}. Add one on their profile, or copy their link and share it another way.
            </p>
          )}
          {ready.length > 0 && <p className="text-[13px] text-muted-foreground">Each person gets their own link, which works for 7 days. A link sent earlier stops working.</p>}
        </div>
      )}
      <ModalFooter>
        <Button variant="outline" onClick={onClose} disabled={sending}>{failed ? 'Close' : 'Cancel'}</Button>
        {!failed && <Button onClick={send} loading={sending} disabled={!ready.length}>{!sending && <Send />} Send to {count(ready.length)}</Button>}
      </ModalFooter>
    </Modal>
  )
}

export default function MissingDetailsPage() {
  const { data: session } = useSession()
  const [view, setView] = useState('missing')
  const [kind, setKind] = useState('')
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const [range, setRange] = useState(NO_RANGE)
  const [rows, setRows] = useState(null)
  const [meta, setMeta] = useState(null)
  const [error, setError] = useState(null)
  const [chosen, setChosen] = useState(() => new Map())
  const [dialog, setDialog] = useState(null)
  const latest = useRef(0)

  const load = useCallback(async () => {
    const n = ++latest.current
    try {
      const res = await fetch(`/api/details-requests?${addRange(new URLSearchParams({ view, kind, search, page: String(page) }), range)}`)
      const j = await res.json()
      if (n !== latest.current) return
      if (!res.ok) throw new Error(j.error)
      setRows(j.data); setMeta(j.meta); setError(null)
    } catch (err) { if (n === latest.current) setError(err.message || 'Could not load') }
  }, [view, kind, search, page, range])
  useEffect(() => { load() }, [load])

  // Another list: the ticks belong to the one before.
  const change = (fn) => (v) => { fn(v); setPage(1); setChosen(new Map()) }
  const toggle = (p) => setChosen(m => { const next = new Map(m); if (!next.delete(keyOf(p))) next.set(keyOf(p), p); return next })
  const allTicked = !!rows?.length && rows.every(p => chosen.has(keyOf(p)))
  const toggleAll = () => setChosen(m => {
    const next = new Map(m)
    for (const p of rows) { if (allTicked) next.delete(keyOf(p)); else next.set(keyOf(p), p) }
    return next
  })

  if (error && !rows) return <EmptyState icon={ClipboardPen} title="Could not load the list" description={error} action={<Button variant="outline" onClick={load}>Try again</Button>} />
  if (!rows) return <PageLoader />

  const problem = meta.problems.missing ?? meta.problems.update
  return (
    <div className="space-y-6">
      <PageHeader title="Missing details" description="Ask employees, freelancers and agencies to fill in or update their own details" />

      {problem && (
        <p className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          {problem}{session?.user?.role === 'SUPER_ADMIN' && <> <Link href="/admin/config?tab=whatsapp" className="font-medium underline underline-offset-4">Open WhatsApp settings</Link></>}
        </p>
      )}

      <Card className="overflow-hidden">
        <div className="flex flex-wrap items-center gap-2 border-b border-gray-100 p-3">
          <SearchInput value={search} onChange={change(setSearch)} placeholder="Search by name…" className="w-full sm:w-56" />
          <DateRange value={range} onChange={change(setRange)} label="Link sent any day" />
          {meta.kinds.length > 1 && (
            <NativeSelect aria-label="Type" value={kind} onChange={e => change(setKind)(e.target.value)} className="w-full sm:w-40">
              <option value="">All types</option>
              {meta.kinds.map(k => <option key={k} value={k}>{KINDS[k]}</option>)}
            </NativeSelect>
          )}
          <Tabs size="sm" value={view} onChange={change(setView)} tabs={VIEWS.map(([value, label]) => ({ value, label, count: meta.counts[value] }))} />
        </div>

        {chosen.size > 0 && (
          <div className="flex flex-wrap items-center gap-2 border-b border-gray-100 bg-gray-50 px-4 py-2.5">
            <span className="mr-auto text-sm font-medium text-gray-900">{count(chosen.size)} selected</span>
            <Button variant="ghost" size="sm" onClick={() => setChosen(new Map())}><X /> Clear</Button>
            <Button size="sm" disabled={chosen.size > 100} title={chosen.size > 100 ? 'Up to 100 people at once' : undefined} onClick={() => setDialog([...chosen.values()])}><Send /> Send on WhatsApp</Button>
          </div>
        )}

        {rows.length === 0 ? (
          <EmptyState icon={ClipboardPen} title={search || range.from || range.to ? 'No results' : EMPTY[view][0]} description={search || range.from || range.to ? 'Try adjusting your filters' : EMPTY[view][1]} />
        ) : (
          <Table className="min-w-[760px]">
            <TableHeader>
              <TableRow>
                <TableHead className="w-10 pr-0"><input type="checkbox" className={checkbox} aria-label="Select everyone on this page" checked={allTicked} onChange={toggleAll} /></TableHead>
                <TableHead>Name</TableHead>
                <TableHead>Missing</TableHead>
                <TableHead>Last link</TableHead>
                <TableHead className="w-px" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map(p => (
                <TableRow key={keyOf(p)}>
                  <TableCell className="w-10 pr-0"><input type="checkbox" className={checkbox} aria-label={`Select ${p.name}`} checked={chosen.has(keyOf(p))} onChange={() => toggle(p)} /></TableCell>
                  <TableCell>
                    <div className="flex items-center gap-3">
                      <Avatar name={p.name} src={p.avatar} size="sm" />
                      <div className="min-w-0">
                        <Link href={`/admin/${PATHS[p.kind]}/${p.id}`} className="font-medium text-gray-900 underline-offset-4 hover:underline">{p.name}</Link>
                        <p className="max-w-[18rem] truncate text-xs text-muted-foreground">
                          {p.kindLabel}{p.number ? ` · ${p.number}` : <span className="text-red-600"> · No mobile number</span>}
                        </p>
                      </div>
                    </div>
                  </TableCell>
                  <TableCell><Missing person={p} /></TableCell>
                  <TableCell><LinkProgress progress={p.progress} /></TableCell>
                  <TableCell>
                    <div className="flex items-center justify-end gap-1">
                      <Button variant="outline" size="xs" onClick={() => setDialog([p])}><Send /> {p.progress.state === 'NONE' ? 'Send' : 'Send again'}</Button>
                      <ActionMenu items={[
                        meta.canCopy && { label: 'Copy link', icon: Link2, onClick: async () => { if (await copyDetailsLink(p)) load() } },
                        { label: 'Open profile', icon: Eye, href: `/admin/${PATHS[p.kind]}/${p.id}` },
                      ]} />
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}

        {meta.pages > 1 && (
          <div className="border-t border-gray-100 px-4 py-3"><Pagination meta={meta} onChange={setPage} /></div>
        )}
      </Card>

      {dialog && <SendDialog people={dialog} problems={meta.problems} onClose={() => setDialog(null)} onSent={() => { setChosen(new Map()); load() }} />}
    </div>
  )
}

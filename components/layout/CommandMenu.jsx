'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { useSession } from 'next-auth/react'
import * as Dialog from '@radix-ui/react-dialog'
import {
  ArrowRightLeft, Briefcase, Building2, ClipboardList, CornerDownLeft, FileSignature, FileText, Files,
  Landmark, Laptop, Loader2, Receipt, Search, ShoppingCart, TrendingUp, UserCheck, UserCog, UserRound, Users, Wallet,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import { prepareQuery, scoreRecord, looseScore, MATCH_SCORE } from '@/lib/fuzzy'
import { ACCOUNT_NAV, COMMAND_EXTRAS, canSee, visibleNav } from './nav'
import { usePhone } from '@/components/telephony/PhoneProvider'

// Record types of GET /api/search: section heading + icon.
const TYPES = {
  EXPENSE:          { label: 'Expenses',          icon: Receipt },
  TRANSACTION:      { label: 'Transactions',      icon: ArrowRightLeft },
  INVOICE:          { label: 'Invoices',          icon: FileText },
  COMBINED_INVOICE: { label: 'Combined invoices', icon: Files },
  QUOTATION:        { label: 'Quotations',        icon: FileSignature },
  PROJECT:          { label: 'Projects',          icon: Briefcase },
  CLIENT:           { label: 'Customers',         icon: UserCheck },
  PRODUCT_USER:     { label: 'Product users',     icon: UserRound },
  LEAD:             { label: 'Leads',             icon: TrendingUp },
  TASK:             { label: 'Tasks',             icon: ClipboardList },
  EMPLOYEE:         { label: 'Employees',         icon: Users },
  FREELANCER:       { label: 'Freelancers',       icon: UserCog },
  AGENCY:           { label: 'Agencies',          icon: Landmark },
  VENDOR:           { label: 'Vendors',           icon: Building2 },
  PURCHASE_BILL:    { label: 'Purchase bills',    icon: ShoppingCart },
  ASSET:            { label: 'Assets',            icon: Laptop },
  MONEY_ACCOUNT:    { label: 'Money accounts',    icon: Wallet },
}
const PAGE_LIMIT = 6
const CLOSE_EXTRA = 3   // closest records shown next to one or two real hits
const DEBOUNCE_MS = 180

/**
 * ⌘K / Ctrl+K — the universal search: pages and actions (matched here) and every
 * record the person may open (GET /api/search), typo-tolerant. When nothing
 * really matches it shows the closest results instead of nothing.
 */
export default function CommandMenu({ open, onOpenChange }) {
  const router = useRouter()
  const { data: session } = useSession()
  const [query, setQuery] = useState('')
  const [index, setIndex] = useState(0)
  const [remote, setRemote] = useState({ query: '', results: [], closest: false })
  const [loading, setLoading] = useState(false)
  const listRef = useRef(null)
  const seq = useRef(0)

  // Global shortcut
  useEffect(() => {
    function onKey(e) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        onOpenChange(!open)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onOpenChange])

  useEffect(() => {
    if (open) { setQuery(''); setIndex(0); setRemote({ query: '', results: [], closest: false }) }
  }, [open])

  const hasPhone = !!usePhone()
  const pages = useMemo(() => {
    const out = []
    for (const entry of visibleNav(session, { phone: hasPhone })) {
      if (entry.items) entry.items.forEach(i => out.push({ ...i, group: entry.label }))
      else out.push({ ...entry, group: 'Pages' })
    }
    COMMAND_EXTRAS.filter(i => canSee(i, session)).forEach(i => out.push(i))
    ACCOUNT_NAV.filter(i => canSee(i, session)).forEach(i => out.push({ ...i, group: 'Account' }))
    return out
  }, [session, hasPhone])

  // Records: debounced, the latest query only.
  const q = query.trim()
  useEffect(() => {
    if (!open || !q) { setLoading(false); return }
    const mine = ++seq.current
    const ctrl = new AbortController()
    setLoading(true)
    const t = setTimeout(async () => {
      try {
        const res = await fetch(`/api/search?q=${encodeURIComponent(q)}`, { signal: ctrl.signal })
        const json = await res.json().catch(() => ({}))
        if (mine !== seq.current) return
        setRemote(res.ok && json.data ? json.data : { query: q, results: [], closest: false })
      } catch (err) {
        if (err?.name !== 'AbortError' && mine === seq.current) setRemote({ query: q, results: [], closest: false })
      } finally {
        if (mine === seq.current) setLoading(false)
      }
    }, DEBOUNCE_MS)
    return () => { clearTimeout(t); ctrl.abort() }
  }, [q, open])

  // Rows: pages first by their own score, then the record groups best-first;
  // nothing at all ⇒ the closest pages.
  const { rows, closestOnly } = useMemo(() => {
    if (!q) return { rows: pages.map(p => ({ kind: 'page', item: p, group: p.group })), closestOnly: false }
    const pq = prepareQuery(q)
    const pageFields = (p) => [[p.label, 1], [p.group, 0.6], [p.keywords, 0.85]]
    const pageHits = pages
      .map(p => ({ p, score: scoreRecord(pq, pageFields(p)) }))
      .filter(x => x.score >= MATCH_SCORE)
      .sort((a, b) => b.score - a.score)
      .slice(0, PAGE_LIMIT)

    // Only the response for what is typed now (an older one would flash stale rows).
    const records = remote.query === q ? remote.results : []
    const groups = new Map()
    for (const r of records.filter(r => !r.closest)) {
      const key = r.type
      if (!groups.has(key)) groups.set(key, { label: TYPES[r.type]?.label ?? 'Results', best: r.score, items: [] })
      groups.get(key).items.push(r)
    }
    const ordered = []
    if (pageHits.length) ordered.push({ label: 'Pages', best: pageHits[0].score, rows: pageHits.map(x => ({ kind: 'page', item: x.p })) })
    for (const g of groups.values()) ordered.push({ label: g.label, best: g.best, rows: g.items.map(r => ({ kind: 'record', item: r })) })
    ordered.sort((a, b) => b.best - a.best)

    // The nearest records fill in when there are few real hits: all of them when
    // there are none, a few next to one or two, none once there is plenty.
    const hits = pageHits.length + records.filter(r => !r.closest).length
    const room = hits === 0 ? Infinity : hits < 3 ? CLOSE_EXTRA : 0
    const close = records.filter(r => r.closest).slice(0, room)
    if (close.length) ordered.push({ label: 'Closest matches', best: 0, rows: close.map(r => ({ kind: 'record', item: r })) })

    let out = ordered.flatMap(g => g.rows.map(r => ({ ...r, group: g.label })))
    let closestOnly = !pageHits.length && !records.some(r => !r.closest)
    // Still nothing (or the records are on their way): the nearest pages.
    if (!out.length) {
      out = pages
        .map(p => ({ p, score: looseScore(pq, pageFields(p)) }))
        .sort((a, b) => b.score - a.score)
        .slice(0, PAGE_LIMIT)
        .map(x => ({ kind: 'page', item: x.p, group: 'Closest pages' }))
      closestOnly = true
    }
    return { rows: out, closestOnly }
  }, [q, pages, remote])

  useEffect(() => { setIndex(0) }, [q, remote])

  // Keep the highlighted row in view.
  useEffect(() => {
    listRef.current?.querySelector(`[data-index="${index}"]`)?.scrollIntoView({ block: 'nearest' })
  }, [index])

  function go(row) {
    if (!row) return
    onOpenChange(false)
    router.push(row.item.href)
  }

  function onKeyDown(e) {
    if (e.key === 'ArrowDown') { e.preventDefault(); setIndex(i => Math.min(i + 1, rows.length - 1)) }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setIndex(i => Math.max(i - 1, 0)) }
    else if (e.key === 'Enter') { e.preventDefault(); go(rows[index]) }
  }

  // Group consecutive rows under their section heading.
  const sections = []
  rows.forEach((row, i) => {
    const last = sections[sections.length - 1]
    if (last && last.group === row.group) last.items.push({ row, i })
    else sections.push({ group: row.group, items: [{ row, i }] })
  })
  const waiting = loading && remote.query !== q

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-[80] bg-black/30 backdrop-blur-[2px] data-[state=open]:animate-in data-[state=open]:fade-in-0" />
        <Dialog.Content
          className="fixed left-1/2 top-[12vh] z-[80] w-[calc(100%-1.5rem)] max-w-2xl -translate-x-1/2 overflow-hidden rounded-2xl border border-gray-200/80 bg-white shadow-2xl outline-none data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95 duration-150"
          onKeyDown={onKeyDown}
        >
          <Dialog.Title className="sr-only">Search</Dialog.Title>
          <Dialog.Description className="sr-only">Search records, pages and actions</Dialog.Description>
          <div className="flex items-center gap-2.5 border-b border-gray-100 px-4">
            <Search className="size-4 shrink-0 text-gray-400" />
            <input
              autoFocus
              value={query}
              onChange={e => setQuery(e.target.value)}
              placeholder="Search expenses, invoices, customers, projects, pages…"
              aria-label="Search"
              className="h-12 w-full border-0 bg-transparent p-0 text-sm text-gray-900 outline-none placeholder:text-gray-400 focus:ring-0"
            />
            {loading && <Loader2 className="size-4 shrink-0 animate-spin text-gray-400" aria-label="Searching" />}
            <kbd className="hidden rounded-md border border-gray-200 bg-gray-50 px-1.5 py-0.5 text-[11px] font-medium text-gray-500 sm:inline">Esc</kbd>
          </div>

          {q && closestOnly && !waiting && (
            <p className="border-b border-gray-100 bg-amber-50/60 px-4 py-2 text-xs text-amber-800">
              No exact match for “{q}”. Showing the closest results.
            </p>
          )}

          <div ref={listRef} className="max-h-[min(460px,62vh)] overflow-y-auto p-1.5" role="listbox" aria-label="Results">
            {sections.map(section => (
              <div key={`${section.group}-${section.items[0].i}`} className="pb-1">
                <p className="px-2.5 pb-1 pt-2 text-xs font-medium text-muted-foreground">{section.group}</p>
                {section.items.map(({ row, i }) => (
                  <ResultRow key={`${row.item.href}-${i}`} row={row} index={i} active={i === index}
                    onHover={() => setIndex(i)} onPick={() => go(row)} />
                ))}
              </div>
            ))}
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

function ResultRow({ row, index, active, onHover, onPick }) {
  const record = row.kind === 'record'
  const Icon = record ? (TYPES[row.item.type]?.icon ?? Search) : row.item.icon
  const title = record ? row.item.title : row.item.label
  const typeLabel = record && row.group === 'Closest matches' ? TYPES[row.item.type]?.label : null
  return (
    <button
      data-index={index}
      type="button"
      role="option"
      aria-selected={active}
      onMouseMove={onHover}
      onClick={onPick}
      className={cn(
        'flex w-full items-center gap-3 rounded-lg px-2.5 py-2 text-left text-sm transition-colors',
        active ? 'bg-gray-100 text-gray-900' : 'text-gray-700'
      )}
    >
      {Icon && (
        <span className="flex size-7 shrink-0 items-center justify-center rounded-md border border-gray-200/80 bg-white shadow-xs">
          <Icon className="size-3.5 text-gray-600" />
        </span>
      )}
      <span className="min-w-0 flex-1">
        <span className="block truncate">{title}</span>
        {record && row.item.subtitle && (
          <span className="block truncate text-xs text-muted-foreground">{row.item.subtitle}</span>
        )}
      </span>
      {typeLabel && <span className="shrink-0 text-xs text-muted-foreground">{typeLabel}</span>}
      {active && <CornerDownLeft className="size-3.5 shrink-0 text-gray-400" />}
    </button>
  )
}

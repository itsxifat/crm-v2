'use client'

import { useState, useEffect, useCallback } from 'react'
import toast from 'react-hot-toast'
import { Plus, X, Printer, Receipt, FileText } from 'lucide-react'
import FileUpload from '@/components/ui/FileUpload'
import Badge from '@/components/ui/Badge'
import Button, { buttonVariants } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import EmptyState from '@/components/ui/EmptyState'
import LoadingSpinner from '@/components/ui/LoadingSpinner'
import PageHeader from '@/components/ui/PageHeader'
import { Field, Input, NativeSelect, Textarea, inputClass } from '@/components/ui/Input'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/Table'
import UnitSelect from '@/components/finance/UnitSelect'
import UnitSplitField, { splitPayload, splitProblem } from '@/components/finance/UnitSplitField'
import { CURRENCIES } from '@/lib/currencies'
import { useConfig, subcategoriesFor } from '@/lib/useConfig'
import { ventureUnit, isValidUnit, unitLabel, projectVentureIds, ventureLabelOf } from '@/lib/units'
import { dhakaDayKey } from '@/lib/dhakaTime'
import { safeLinkUrl } from '@/lib/inventory/constants'
import DeepLink, { clearDeepLink } from '@/components/layout/DeepLink'
import { cn } from '@/lib/utils'
import ListFilters, { NoMatches } from '@/components/ui/ListFilters'
import { NO_RANGE, addRange } from '@/lib/dateRange'

const fmtDate = (d) => d ? new Date(d).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : '—'
const fmt     = (n, c = 'BDT') => `${(n ?? 0).toLocaleString('en-BD', { minimumFractionDigits: 2 })} ${c}`

const STATUS_BADGE = {
  PENDING:    'warning',
  PAID:       'primary',
  AUTHORIZED: 'success',
  REJECTED:   'danger',
}
const STATUS_LABEL = {
  PENDING:    'Pending review',
  PAID:       'Paid — awaiting authorization',
  AUTHORIZED: 'Reimbursed',
  REJECTED:   'Rejected',
}

// ─── Expense detail (a row, or ?expense=<id> from the universal search) ───────

const fileUrl = (url) => {
  const u = safeLinkUrl(url)
  return u && (u.startsWith('/uploads/') || /^https?:\/\//i.test(u)) ? u : null
}

function ExpenseDetail({ expense: e, onClose }) {
  const id = e.id ?? e._id
  const issued = e.status !== 'PENDING' && e.status !== 'REJECTED'
  const rows = [
    ['Expense ID', e.expenseId],
    ['Category', [e.category, e.subcategory].filter(Boolean).join(' / ') || null],
    ['Project', e.projectId?.name ?? null],
    ['Expense date', fmtDate(e.date ?? e.createdAt)],
    ['Paid on', e.paidAt ? fmtDate(e.paidAt) : null],
    ['Paid from', e.accountId?.name ?? null],
    ['Transaction ID', e.paymentTxnId ?? null],
    ['Reviewed by', e.reviewedBy?.name ?? null],
    ['Notes', e.notes ?? null],
  ].filter(([, v]) => v)
  const links = [
    issued && { href: `/api/expenses/${id}/voucher`, label: 'Invoice', icon: Printer },
    fileUrl(e.invoiceUrl) && { href: fileUrl(e.invoiceUrl), label: 'Your bill / receipt', icon: FileText },
    fileUrl(e.paymentProofUrl) && { href: fileUrl(e.paymentProofUrl), label: 'Payment proof', icon: FileText },
    e.status === 'AUTHORIZED' && fileUrl(e.signedInvoiceUrl) && { href: fileUrl(e.signedInvoiceUrl), label: 'Authorized', icon: FileText },
  ].filter(Boolean)

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-[2px]">
      <div className="flex max-h-[90vh] w-full max-w-lg flex-col rounded-2xl border border-gray-200/80 bg-white shadow-2xl">
        <div className="flex shrink-0 items-start justify-between gap-4 px-6 pb-3 pt-5">
          <h3 className="min-w-0 break-words text-base font-semibold tracking-tight text-gray-900">{e.title}</h3>
          <Button variant="ghost" size="icon-sm" onClick={onClose} aria-label="Close" className="-mr-1.5 -mt-0.5 text-gray-400">
            <X />
          </Button>
        </div>
        <div className="flex-1 space-y-4 overflow-y-auto px-6 pb-5 pt-1">
          <div className="flex items-center justify-between gap-3 rounded-lg bg-gray-50 p-4">
            <Badge variant={STATUS_BADGE[e.status] ?? 'default'}>{STATUS_LABEL[e.status] ?? e.status}</Badge>
            <span className="text-lg font-semibold tabular-nums text-gray-900">{fmt(e.amount, e.currency)}</span>
          </div>
          <dl className="grid grid-cols-[minmax(0,8rem)_1fr] gap-x-4 gap-y-2 text-sm">
            {rows.map(([k, v]) => (
              <div key={k} className="contents">
                <dt className="text-muted-foreground">{k}</dt>
                <dd className="min-w-0 whitespace-pre-line break-words text-gray-900">{v}</dd>
              </div>
            ))}
          </dl>
          {links.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {links.map(l => (
                <a key={l.label} href={l.href} target="_blank" rel="noreferrer" className={buttonVariants({ variant: 'outline', size: 'xs' })}>
                  <l.icon /> {l.label}
                </a>
              ))}
            </div>
          )}
        </div>
        <div className="flex shrink-0 justify-end rounded-b-2xl border-t border-gray-100 bg-gray-50/60 px-6 py-3.5">
          <Button variant="outline" onClick={onClose}>Close</Button>
        </div>
      </div>
    </div>
  )
}

// ─── Submit Expense Modal ─────────────────────────────────────────────────────

const projectOptionLabel = (p) => (p.projectCode ? `${p.name} (${p.projectCode})` : p.name)

function ExpenseModal({ onClose, onSaved, initialProjectId = '' }) {
  const [form, setForm] = useState({
    title: '', amount: '', currency: 'BDT',
    date: dhakaDayKey(),
    projectId: initialProjectId, category: '', subcategory: '', invoiceUrl: '', notes: '',
  })
  // Projects to file the expense under: the ones you are on the team of first, then
  // (for those who may see every project) the rest.
  const [myProjects,    setMyProjects]    = useState([])
  const [otherProjects, setOtherProjects] = useState([])
  const [saving,   setSaving]   = useState(false)
  // Venture / product: picked by hand, else the submitter's own venture; a
  // project decides it (its venture, shown read-only).
  const [unitChoice, setUnitChoice] = useState('')
  const [myVenture,  setMyVenture]  = useState(null)
  // Divided between ventures: [{ unit, amount }] (null = not split).
  const [split,      setSplit]      = useState(null)
  const { expenseCategories, config } = useConfig()

  useEffect(() => {
    Promise.all([
      fetch('/api/projects?mine=true&limit=200').then(r => (r.ok ? r.json() : null)).catch(() => null),
      fetch('/api/projects?limit=100').then(r => (r.ok ? r.json() : null)).catch(() => null),
    ]).then(([mine, all]) => {
      const own = mine?.data ?? []
      const ids = new Set(own.map(p => p.id ?? p._id))
      setMyProjects(own)
      setOtherProjects((all?.data ?? []).filter(p => !ids.has(p.id ?? p._id)))
    })
    // Own employee record (404 for staff without one — then nothing is pre-filled).
    fetch('/api/employee/profile')
      .then(r => (r.ok ? r.json() : null))
      .then(j => setMyVenture(j?.data?.venture ?? null))
      .catch(() => {})
  }, [])

  function set(k, v) { setForm(f => ({ ...f, [k]: v })) }

  // Subcategories belong to the chosen category; changing category resets it.
  const subcats  = subcategoriesFor(expenseCategories, form.category)
  const hasProof = !!form.invoiceUrl
  const detailOk = hasProof || form.notes.trim().length >= 30

  const projects     = [...myProjects, ...otherProjects]
  const project      = form.projectId ? (projects.find(p => (p.id ?? p._id) === form.projectId) ?? null) : null
  // A project's cost is one of its ventures (the lead unless another is picked).
  const projectUnits = projectVentureIds(project).map(ventureUnit).filter(Boolean)
  const projectUnit  = projectUnits.length > 1
    ? (projectUnits.includes(unitChoice) ? unitChoice : projectUnits[0])
    : (projectUnits[0] ?? null)
  const ownUnit      = config && isValidUnit(ventureUnit(myVenture), config) ? ventureUnit(myVenture) : ''
  const unit         = projectUnit ?? (unitChoice || ownUnit)

  async function save() {
    if (!form.title.trim())        { toast.error('Enter a reason / title'); return }
    if (!(Number(form.amount) > 0)) { toast.error('Enter a valid amount'); return }
    if (!form.category)            { toast.error('Select a category'); return }
    if (subcats.length > 0 && !form.subcategory) { toast.error('Select a subcategory'); return }
    if (!unit && !split)           { toast.error('Choose the venture / product'); return }
    const problem = splitProblem(split, form.amount, config)
    if (problem)                   { toast.error(problem); return }
    if (!detailOk)                 { toast.error('Attach a proof, or describe the expense in detail (30+ characters)'); return }
    setSaving(true)
    try {
      const res  = await fetch('/api/expenses', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title:      form.title.trim(),
          amount:     Number(form.amount),
          currency:   form.currency,
          date:       form.date,
          projectId:  form.projectId || undefined,
          unit,
          ...(split && { unitSplits: splitPayload(split) }),
          category:   form.category,
          subcategory: form.subcategory || undefined,
          invoiceUrl: form.invoiceUrl || undefined,
          notes:      form.notes.trim() || undefined,
        }),
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error)
      toast.success('Expense submitted for approval')
      onSaved(); onClose()
    } catch (err) { toast.error(err.message) }
    finally { setSaving(false) }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-[2px]">
      <div className="flex max-h-[90vh] w-full max-w-lg flex-col rounded-2xl border border-gray-200/80 bg-white shadow-2xl">
        <div className="flex shrink-0 items-start justify-between gap-4 px-6 pb-3 pt-5">
          <h3 className="text-base font-semibold tracking-tight text-gray-900">Submit expense</h3>
          <Button variant="ghost" size="icon-sm" onClick={onClose} aria-label="Close" className="-mr-1.5 -mt-0.5 text-gray-400">
            <X />
          </Button>
        </div>

        <div className="grid flex-1 gap-4 overflow-y-auto px-6 pb-5 pt-1 sm:grid-cols-2">
          <Field label="Reason / title" required className="sm:col-span-2">
            <Input value={form.title} onChange={e => set('title', e.target.value)} placeholder="e.g. Taxi to client meeting" />
          </Field>
          <Field label="Amount" required>
            <Input type="number" step="0.01" value={form.amount} onChange={e => set('amount', e.target.value)} placeholder="0.00" />
          </Field>
          <Field label="Currency">
            <NativeSelect value={form.currency} onChange={e => set('currency', e.target.value)}>
              {CURRENCIES.map(c => <option key={c.code} value={c.code}>{c.code} — {c.label}</option>)}
            </NativeSelect>
          </Field>
          <Field label="Date">
            <Input type="date" value={form.date} onChange={e => set('date', e.target.value)} />
          </Field>
          <Field label="Project" hint={myProjects.length ? undefined : 'Projects you are on the team of are listed here.'}>
            <NativeSelect value={form.projectId} onChange={e => set('projectId', e.target.value)}>
              <option value="">None</option>
              {myProjects.length > 0 && (
                <optgroup label="Your projects">
                  {myProjects.map(p => <option key={p.id ?? p._id} value={p.id ?? p._id}>{projectOptionLabel(p)}</option>)}
                </optgroup>
              )}
              {otherProjects.length > 0 && (
                <optgroup label={myProjects.length ? 'Other projects' : 'Projects'}>
                  {otherProjects.map(p => <option key={p.id ?? p._id} value={p.id ?? p._id}>{projectOptionLabel(p)}</option>)}
                </optgroup>
              )}
              {/* A project picked before the lists load (link from a project page). */}
              {form.projectId && !project && <option value={form.projectId}>Loading…</option>}
            </NativeSelect>
          </Field>
          {!split && (
            <Field
              label="Venture / product"
              required
              className="sm:col-span-2"
              hint={projectUnits.length > 1
                ? 'One of the project’s ventures.'
                : projectUnit ? 'Follows the project’s venture.' : 'Company / shared if no venture or product owns it.'}
            >
              {projectUnits.length > 1 ? (
                <NativeSelect value={projectUnit} onChange={e => setUnitChoice(e.target.value)}>
                  {projectUnits.map(u => <option key={u} value={u}>{ventureLabelOf(u.slice('VENTURE:'.length), config ?? {})}</option>)}
                </NativeSelect>
              ) : projectUnit ? (
                <div className={cn(inputClass, 'cursor-not-allowed items-center bg-gray-50')}>
                  <span className="truncate text-gray-700">{unitLabel(projectUnit, config ?? {})}</span>
                </div>
              ) : (
                <UnitSelect value={unitChoice || ownUnit} onChange={v => setUnitChoice(v ?? '')} required />
              )}
            </Field>
          )}
          <div className="sm:col-span-2">
            <UnitSplitField rows={split} onChange={setSplit} total={form.amount} currency={form.currency}
              suggested={projectUnits} current={unit} />
          </div>
          <Field
            label="Category"
            required
            error={expenseCategories.length === 0 ? 'No expense categories set up in Config → Finance.' : undefined}
          >
            <NativeSelect value={form.category}
              onChange={e => setForm(f => ({ ...f, category: e.target.value, subcategory: '' }))}
              disabled={expenseCategories.length === 0}>
              <option value="">Select…</option>
              {expenseCategories.map(c => <option key={c.id ?? c.label} value={c.label}>{c.label}</option>)}
            </NativeSelect>
          </Field>
          <Field label="Subcategory" required={subcats.length > 0}>
            <NativeSelect value={form.subcategory} onChange={e => set('subcategory', e.target.value)}
              disabled={!form.category || subcats.length === 0}>
              <option value="">
                {!form.category ? 'Select a category first' : subcats.length === 0 ? 'None' : 'Select…'}
              </option>
              {subcats.map(s => <option key={s} value={s}>{s}</option>)}
            </NativeSelect>
          </Field>
          <div className="sm:col-span-2">
            <FileUpload
              label="Proof / memo / invoice"
              value={form.invoiceUrl}
              onUploaded={url => set('invoiceUrl', url)}
            />
          </div>
          <Field label="Description" required={!hasProof} className="sm:col-span-2">
            <Textarea value={form.notes} onChange={e => set('notes', e.target.value)} rows={3}
              placeholder="What was it for?"
              className="resize-none" />
            {!hasProof && (
              <p className={`mt-1.5 text-xs ${detailOk ? 'text-muted-foreground' : 'text-amber-700'}`}>
                No proof attached — describe it in detail ({form.notes.trim().length}/30 characters).
              </p>
            )}
          </Field>
        </div>

        <div className="flex shrink-0 justify-end gap-2 rounded-b-2xl border-t border-gray-100 bg-gray-50/60 px-6 py-3.5">
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button onClick={save} loading={saving}>Submit</Button>
        </div>
      </div>
    </div>
  )
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function MyExpensesPage() {
  const [rows,     setRows]     = useState([])
  const [loading,  setLoading]  = useState(true)
  const [addModal, setAddModal] = useState(false)
  // ?project=<id> (a project page's "Submit my expense"): open the form for that project.
  const [linkedProject, setLinkedProject] = useState('')
  useEffect(() => {
    const pid = new URLSearchParams(window.location.search).get('project')
    if (pid && /^[a-f0-9]{24}$/i.test(pid)) { setLinkedProject(pid); setAddModal(true) }
  }, [])
  const [page,     setPage]     = useState(1)
  const [pages,    setPages]    = useState(1)
  const [detail,   setDetail]   = useState(null)

  // ?expense=<id> (the universal search ⌘K): open that expense.
  function openExpense(id) {
    fetch(`/api/expenses/${id}`)
      .then(async r => ({ ok: r.ok, json: await r.json().catch(() => ({})) }))
      .then(({ ok, json }) => {
        if (ok && json.data) setDetail(json.data)
        else toast.error(json.error === 'Forbidden' ? 'That expense is not yours' : (json.error || 'Expense not found'))
      })
      .catch(() => toast.error('Could not open the expense'))
  }
  const [total,    setTotal]    = useState(0)
  const [search,   setSearch]   = useState('')
  const [range,    setRange]    = useState(NO_RANGE)
  const filtered = !!(search.trim() || range.from || range.to)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      // Only the user's own reimbursement submissions — not company expenses they logged.
      const qs = addRange(new URLSearchParams({ mine: 'true', origin: 'REIMBURSEMENT', limit: '50', page: String(page) }), range)
      if (search.trim()) qs.set('search', search.trim())
      const res  = await fetch(`/api/expenses?${qs}`)
      const json = await res.json()
      if (!res.ok) throw new Error(json.error)
      setRows(json.data ?? [])
      setPages(Math.max(1, json.meta?.pages ?? 1))
      setTotal(json.meta?.total ?? (json.data ?? []).length)
    } catch (err) {
      toast.error(err.message ?? 'Failed to load your expenses')
    } finally {
      setLoading(false)
    }
  }, [page, search, range])

  useEffect(() => { load() }, [load])

  return (
    <div className="space-y-6">
      <PageHeader
        title="My expenses"
        actions={<Button onClick={() => setAddModal(true)}><Plus /> New expense</Button>}
      />

      <ListFilters search={search} onSearch={v => { setSearch(v); setPage(1) }} range={range} onRange={r => { setRange(r); setPage(1) }}
        debounceMs={300} placeholder="Expense ID, reason or note…" dateLabel="Any expense date" />

      <Card className="overflow-hidden">
        {loading ? (
          <LoadingSpinner className="py-16" />
        ) : rows.length === 0 && filtered ? (
          <NoMatches onClear={() => { setSearch(''); setRange(NO_RANGE); setPage(1) }} />
        ) : rows.length === 0 ? (
          <EmptyState
            icon={Receipt}
            title="No expenses yet"
            action={<Button variant="outline" size="sm" onClick={() => setAddModal(true)}><Plus /> New expense</Button>}
          />
        ) : (
          <Table className="min-w-[720px]">
            <TableHeader>
              <TableRow>
                <TableHead>Expense ID</TableHead>
                <TableHead>Reason</TableHead>
                <TableHead className="text-right">Amount</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Date</TableHead>
                <TableHead><span className="sr-only">Actions</span></TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map(r => (
                <TableRow key={r.id ?? r._id}>
                  <TableCell className="whitespace-nowrap text-xs font-medium text-muted-foreground">{r.expenseId ?? '—'}</TableCell>
                  <TableCell>
                    <button type="button" onClick={() => setDetail(r)}
                      className="block max-w-[260px] truncate text-left text-sm font-medium text-gray-900 underline-offset-4 hover:underline">
                      {r.title}
                    </button>
                    {r.category && <p className="mt-0.5 text-xs text-muted-foreground">{r.category}{r.subcategory ? ` / ${r.subcategory}` : ''}</p>}
                    {r.projectId?.name && <p className="mt-0.5 text-xs text-muted-foreground">{r.projectId.name}</p>}
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-right font-medium tabular-nums text-gray-900">{fmt(r.amount, r.currency)}</TableCell>
                  <TableCell>
                    <Badge variant={STATUS_BADGE[r.status] ?? 'default'}>
                      {STATUS_LABEL[r.status] ?? r.status}
                    </Badge>
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-[13px] text-muted-foreground">{fmtDate(r.date ?? r.createdAt)}</TableCell>
                  <TableCell>
                    <div className="flex items-center justify-end gap-2">
                      {r.status !== 'PENDING' && r.status !== 'REJECTED' && (
                        <a href={`/api/expenses/${r.id ?? r._id}/voucher`} target="_blank" rel="noreferrer"
                          className={buttonVariants({ variant: 'outline', size: 'xs' })}>
                          <Printer /> Invoice
                        </a>
                      )}
                      {r.status === 'AUTHORIZED' && r.signedInvoiceUrl && (
                        <a href={r.signedInvoiceUrl} target="_blank" rel="noreferrer"
                          className={buttonVariants({ variant: 'outline', size: 'xs' })}>
                          <FileText className="size-3.5 text-emerald-600" /> Authorized
                        </a>
                      )}
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
        {pages > 1 && (
          <div className="flex items-center justify-between border-t border-gray-100 px-4 py-3">
            <p className="text-xs text-muted-foreground">Page {page} of {pages} · {total} submissions</p>
            <div className="flex items-center gap-2">
              <Button variant="outline" size="xs" onClick={() => setPage(p => Math.max(1, p - 1))} disabled={page <= 1 || loading}>
                Previous
              </Button>
              <Button variant="outline" size="xs" onClick={() => setPage(p => Math.min(pages, p + 1))} disabled={page >= pages || loading}>
                Next
              </Button>
            </div>
          </div>
        )}
      </Card>

      {addModal && (
        <ExpenseModal initialProjectId={linkedProject}
          onClose={() => {
            setAddModal(false)
            if (linkedProject) { setLinkedProject(''); window.history.replaceState(null, '', window.location.pathname) }
          }}
          onSaved={() => (page === 1 ? load() : setPage(1))} />
      )}

      <DeepLink param="expense" onOpen={openExpense} />
      {detail && <ExpenseDetail expense={detail} onClose={() => { setDetail(null); clearDeepLink('expense') }} />}
    </div>
  )
}

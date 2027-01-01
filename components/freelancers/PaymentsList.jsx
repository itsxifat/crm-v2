'use client'

import { useState } from 'react'
import Link from 'next/link'
import { ExternalLink, Printer, Wallet } from 'lucide-react'
import { formatCurrency } from '@/lib/utils'
import Badge from '@/components/ui/Badge'
import Button, { buttonVariants } from '@/components/ui/Button'
import EmptyState from '@/components/ui/EmptyState'
import Modal, { ModalFooter } from '@/components/ui/Modal'
import { FilteredList } from '@/components/ui/ListFilters'
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from '@/components/ui/Table'

const STATUS = {
  PAID:      { label: 'Paid', variant: 'success' },
  REQUESTED: { label: 'Awaiting payment', variant: 'warning' },
  CANCELLED: { label: 'Cancelled', variant: 'default' },
}
const KIND = { ENGAGEMENT: 'Project work', SALARY: 'Monthly salary', EXPENSE: 'Project expense' }

const day = (d) => (d ? new Date(d).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'Asia/Dhaka' }) : null)
const words = (s) => (s ? String(s).replace(/_/g, ' ').toLowerCase().replace(/^\w/, c => c.toUpperCase()) : null)
const kindOf = (p) => (p.kind === 'EXPENSE' && !p.project ? 'Other payment' : KIND[p.kind])
const money = (n, c) => (n === null || n === undefined ? 'Hidden' : formatCurrency(n, c))

/**
 * What a freelancer or agency was paid and is owed, each with its project ID; a row opens the details.
 *   <PaymentsList payments={data.payments} staff />   staff also see the expense, account and ledger entry
 */
export default function PaymentsList({ payments = [], staff = false }) {
  const [open, setOpen] = useState(null)
  if (!payments.length) return <EmptyState icon={Wallet} title="No payments yet" />
  return (
    <>
      <FilteredList rows={payments} date={p => p.date} dateLabel="Any day" placeholder="Project ID, name or number…"
        text={p => [p.title, p.project?.code, p.project?.name, p.period, p.expenseNo, p.voucherNo, p.reference, p.ledgerNo, kindOf(p), STATUS[p.status]?.label]}>
        {shown => (
          <Table className="min-w-[640px]">
            <TableHeader>
              <TableRow>
                <TableHead>Project ID</TableHead>
                <TableHead>For</TableHead>
                <TableHead className="text-right">Amount</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Date</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {shown.map(p => (
                <TableRow key={p.id} className="cursor-pointer" onClick={() => setOpen(p)}>
                  <TableCell className="whitespace-nowrap font-mono text-xs text-gray-700">{p.project?.code ?? '—'}</TableCell>
                  <TableCell>
                    <button type="button" onClick={e => { e.stopPropagation(); setOpen(p) }}
                      className="text-left font-medium text-gray-900 underline-offset-4 hover:underline">{p.title}</button>
                    <p className="text-xs text-muted-foreground">
                      {[kindOf(p), p.kind === 'EXPENSE' && p.project?.name !== p.title ? p.project?.name : null, p.expenseNo].filter(Boolean).join(' · ')}
                    </p>
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-right font-medium tabular-nums text-gray-900">{money(p.amount, p.currency)}</TableCell>
                  <TableCell><Badge variant={STATUS[p.status]?.variant}>{STATUS[p.status]?.label}</Badge></TableCell>
                  <TableCell className="whitespace-nowrap text-muted-foreground">{day(p.date) ?? '—'}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </FilteredList>
      {open && <PaymentDetail p={open} staff={staff} onClose={() => setOpen(null)} />}
    </>
  )
}

function Section({ title, rows }) {
  const list = rows.filter(([, v]) => v !== null && v !== undefined && v !== '' && v !== false)
  if (!list.length) return null
  return (
    <section>
      <h3 className="mb-2 text-sm font-semibold text-gray-900">{title}</h3>
      <dl className="grid grid-cols-[minmax(0,8.5rem)_1fr] gap-x-4 gap-y-2 text-sm">
        {list.map(([k, v]) => (
          <div key={k} className="contents">
            <dt className="text-muted-foreground">{k}</dt>
            <dd className="min-w-0 break-words text-gray-900">{v}</dd>
          </div>
        ))}
      </dl>
    </section>
  )
}

const link = 'inline-flex items-center gap-1 font-medium underline-offset-4 hover:underline'

function PaymentDetail({ p, staff, onClose }) {
  const net = p.tax ? (p.tax.net ?? (p.amount ?? 0) - p.tax.tds - p.tax.vds) : null
  return (
    <Modal open onOpenChange={o => { if (!o) onClose() }} title={p.title} description={kindOf(p)} size="lg">
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-gray-50 p-4">
          <div>
            <p className="text-xl font-semibold tracking-tight tabular-nums text-gray-900">{money(p.amount, p.currency)}</p>
            {p.currency !== 'BDT' && p.amountBDT > 0 && <p className="text-xs text-muted-foreground">≈ {formatCurrency(p.amountBDT, 'BDT')}</p>}
          </div>
          <div className="text-right">
            <Badge variant={STATUS[p.status]?.variant}>{STATUS[p.status]?.label}</Badge>
            {p.date && <p className="mt-1 text-xs text-muted-foreground">{p.paidAt ? 'Paid' : 'Requested'} {day(p.date)}</p>}
          </div>
        </div>

        <Section title="Project" rows={p.project ? [
          ['Project ID', <span key="c" className="font-mono text-[13px]">{p.project.code ?? '—'}</span>],
          ['Name', staff ? <Link key="n" href={`/admin/projects/${p.project.id}`} className={link}>{p.project.name} <ExternalLink className="size-3.5 text-gray-400" /></Link> : p.project.name],
          ['Venture', p.project.venture],
          ['Project status', words(p.project.status)],
        ] : []} />

        <Section title="Work" rows={p.work ? [
          ['Stage', words(p.work.stage)],
          ['Assigned', day(p.work.assignedAt)],
          ['Accepted', day(p.work.acceptedAt)],
          ['Delivered', day(p.work.completedAt)],
          ['Terms', p.work.terms],
        ] : []} />

        <Section title="Payment" rows={[
          ['Salary month', p.period],
          ['Requested', day(p.requestedAt)],
          ['Requested by', p.requestedBy],
          ['Paid on', day(p.paidAt)],
          ['Method', words(p.method)],
          ['Transaction ID', p.reference],
          ['Income tax held', p.tax?.tds > 0 ? formatCurrency(p.tax.tds, p.currency) : null],
          ['VAT held', p.tax?.vds > 0 ? formatCurrency(p.tax.vds, p.currency) : null],
          ['Net paid', net !== null ? formatCurrency(net, p.currency) : null],
          ['Expense no.', p.expenseNo && (staff && p.expenseId
            ? <Link key="e" href={`/admin/accounts?tab=requests&expense=${p.expenseId}`} className={link}>{p.expenseNo} <ExternalLink className="size-3.5 text-gray-400" /></Link>
            : p.expenseNo)],
          ['Voucher no.', p.voucherNo],
          ['Category', p.category],
          ['Paid from', p.paidFrom],
          ['Paid by', p.paidBy],
          ['Ledger entry', p.ledgerId && <Link key="l" href={`/admin/accounts?tab=transactions&tx=${p.ledgerId}`} className={link}>{p.ledgerNo ?? 'Open'} <ExternalLink className="size-3.5 text-gray-400" /></Link>],
          ['Note', p.note],
        ]} />
      </div>
      <ModalFooter>
        {staff && p.expenseId && p.status === 'PAID' && (
          <a href={`/api/expenses/${p.expenseId}/voucher`} target="_blank" rel="noreferrer" className={buttonVariants({ variant: 'outline' })}><Printer /> Voucher</a>
        )}
        <Button variant="outline" onClick={onClose}>Close</Button>
      </ModalFooter>
    </Modal>
  )
}

'use client'

/**
 * /doc/<token> — an invoice or a quotation a client opened from a WhatsApp message,
 * without signing in: the same layout the CRM prints, Download PDF (the browser's
 * print / save as PDF), Pay online when it can be paid, and how to pay by transfer.
 */
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import Image from 'next/image'
import { useParams } from 'next/navigation'
import { AlertCircle, Download, CreditCard, Copy, Check, Landmark, Smartphone, CheckCircle2 } from 'lucide-react'
import { cn } from '@/lib/utils'
import Button from '@/components/ui/Button'
import LoadingSpinner from '@/components/ui/LoadingSpinner'
import InvoicePrintView from '@/components/shared/InvoicePrintView'
import QuotationPrintView from '@/app/admin/quotations/_components/QuotationPrintView'
import { formatMoney } from '@/lib/currencies'

const fmtDay = (d) => d ? new Date(d).toLocaleDateString('en-GB', { day: '2-digit', month: 'long', year: 'numeric', timeZone: 'Asia/Dhaka' }) : null
const PAPER_WIDTH = 820

const INVOICE_STATUS = {
  SENT: 'Awaiting payment', PARTIALLY_PAID: 'Partly paid', OVERDUE: 'Overdue', PAID: 'Paid', CANCELLED: 'Cancelled',
}
const QUOTATION_STATUS = { DRAFT: 'Quotation', SENT: 'Quotation', ACCEPTED: 'Accepted', REJECTED: 'Declined' }

// On paper only the document: no page chrome, no shrinking.
const PRINT_CSS = `
@media print {
  @page { size: A4; margin: 0; }
  html, body { background: #fff !important; }
  body * { visibility: hidden !important; }
  .doc-paper, .doc-paper * { visibility: visible !important; }
  .doc-paper { position: absolute; left: 0; top: 0; width: 100%; zoom: 1 !important; box-shadow: none !important; border: 0 !important; }
}`

function CopyButton({ value }) {
  const [done, setDone] = useState(false)
  return (
    <button type="button" aria-label="Copy" title="Copy"
      onClick={async () => { try { await navigator.clipboard.writeText(value); setDone(true); setTimeout(() => setDone(false), 1500) } catch { /* select instead */ } }}
      className="inline-flex size-7 shrink-0 items-center justify-center rounded-md text-gray-400 hover:bg-gray-100 hover:text-gray-700">
      {done ? <Check className="size-3.5 text-emerald-600" /> : <Copy className="size-3.5" />}
    </button>
  )
}

function PaymentDetails({ details, number }) {
  return (
    <div className="rounded-2xl border border-gray-200/80 bg-white p-5 shadow-xs print:hidden">
      <h2 className="text-sm font-semibold text-gray-900">Pay by bank transfer or mobile banking</h2>
      <p className="mt-0.5 text-[13px] text-muted-foreground">Use <span className="font-medium text-gray-900">{number}</span> as the payment reference, and send us the slip after you pay.</p>
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        {details.blocks.map((b, i) => (
          <div key={i} className="rounded-xl border border-gray-200/80 p-4">
            <p className="flex items-center gap-2 text-sm font-semibold text-gray-900">
              {b.lines.some(([k]) => k === 'Account number') ? <Landmark className="size-4 text-gray-500" /> : <Smartphone className="size-4 text-gray-500" />}
              {b.title}
            </p>
            <dl className="mt-2 space-y-1">
              {b.lines.map(([k, v]) => (
                <div key={k} className="flex items-center justify-between gap-3 text-[13px]">
                  <dt className="text-muted-foreground">{k}</dt>
                  <dd className="flex min-w-0 items-center gap-0.5 font-medium text-gray-900">
                    <span className="truncate tabular-nums">{v}</span>
                    {/number/i.test(k) && <CopyButton value={v} />}
                  </dd>
                </div>
              ))}
            </dl>
          </div>
        ))}
      </div>
      {details.note && <p className="mt-3 text-[13px] text-gray-600">{details.note}</p>}
    </div>
  )
}

/** The print layout, shrunk to fit narrow screens (never on paper). */
function Paper({ children }) {
  const box = useRef(null)
  const [zoom, setZoom] = useState(1)
  useLayoutEffect(() => {
    const el = box.current
    if (!el) return
    const fit = () => setZoom(Math.min(1, el.clientWidth / PAPER_WIDTH))
    fit()
    const ro = new ResizeObserver(fit)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  return (
    <div ref={box} className="w-full">
      <div className="doc-paper overflow-hidden rounded-2xl border border-gray-200/80 bg-white shadow-xs" style={{ zoom }}>
        {children}
      </div>
    </div>
  )
}

export default function DocumentPage() {
  const { token } = useParams()
  const [d, setD] = useState(null)
  const [error, setError] = useState(null)

  const load = useCallback(async () => {
    try {
      const res = await fetch(`/api/doc/${encodeURIComponent(token)}`, { cache: 'no-store' })
      const j = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(j.error || 'This link could not be opened.')
      setD(j.data)
    } catch (err) { setError(err.message) }
  }, [token])
  useEffect(() => { load() }, [load])

  useEffect(() => {
    if (!d) return
    const n = d.kind === 'INVOICE' ? `Invoice ${d.invoice.invoiceNumber}` : `Quotation ${d.quotation.quotationNumber}`
    document.title = d.company?.name ? `${n} · ${d.company.name}` : n
  }, [d])

  if (error) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-gray-50 px-4">
        <div className="max-w-sm rounded-2xl border border-gray-200/80 bg-white p-7 text-center shadow-xs">
          <div className="mx-auto flex size-11 items-center justify-center rounded-full border border-red-200 bg-red-50 text-red-600"><AlertCircle className="size-5" /></div>
          <h1 className="mt-4 text-lg font-semibold tracking-tight text-gray-900">Link not available</h1>
          <p className="mt-1.5 text-sm text-muted-foreground">{error}</p>
        </div>
      </main>
    )
  }
  if (!d) return <main className="min-h-screen bg-gray-50"><LoadingSpinner className="py-32" /></main>

  const isInvoice = d.kind === 'INVOICE'
  const inv = d.invoice
  const q = d.quotation
  const cur = String((isInvoice ? inv.currency : q.currency) || 'BDT').toUpperCase()
  const total = Number(isInvoice ? inv.total : q.total) || 0
  const due = isInvoice ? Math.max(0, total - (Number(inv.paidAmount) || 0)) : null
  const paid = isInvoice && (inv.status === 'PAID' || (due <= 0.005 && total > 0))
  const number = isInvoice ? inv.invoiceNumber : q.quotationNumber
  const status = isInvoice ? (INVOICE_STATUS[inv.status] ?? inv.status) : (QUOTATION_STATUS[q.status] ?? q.status)
  const fileName = `${isInvoice ? 'Invoice' : 'Quotation'} ${number}`

  function download() {
    const before = document.title
    document.title = fileName
    window.print()
    setTimeout(() => { document.title = before }, 1000)
  }

  return (
    <main className="min-h-screen bg-gray-50 px-3 py-6 sm:px-6 sm:py-10">
      <style>{PRINT_CSS}</style>
      <div className="mx-auto w-full max-w-[860px] space-y-4">
        <div className="rounded-2xl border border-gray-200/80 bg-white p-5 shadow-xs print:hidden sm:p-6">
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0">
              <Image src="/en-logo.png" alt={d.company?.name || 'Logo'} width={104} height={26} priority className="mb-4 h-6 w-auto object-contain" />
              <p className="text-[13px] font-medium text-muted-foreground">{isInvoice ? 'Invoice' : 'Quotation'} {number}{d.company?.name ? ` · ${d.company.name}` : ''}</p>
              {isInvoice ? (
                paid ? (
                  <p className="mt-1 flex items-center gap-2 text-2xl font-semibold tracking-tight text-emerald-600"><CheckCircle2 className="size-6" /> Paid in full</p>
                ) : (
                  <p className="mt-1 text-2xl font-semibold tracking-tight text-gray-900 tabular-nums">{formatMoney(due, cur)} <span className="text-base font-medium text-muted-foreground">due</span></p>
                )
              ) : (
                <p className="mt-1 text-2xl font-semibold tracking-tight text-gray-900 tabular-nums">{q.itemPriceOnly ? 'Itemised prices' : formatMoney(total, cur)}</p>
              )}
              <p className="mt-1 text-[13px] text-muted-foreground">
                {status}
                {isInvoice && !paid && inv.dueDate ? ` · due ${fmtDay(inv.dueDate)}` : ''}
                {isInvoice && paid && inv.paidAt ? ` · ${fmtDay(inv.paidAt)}` : ''}
                {!isInvoice && q.validUntil ? ` · valid until ${fmtDay(q.validUntil)}` : ''}
              </p>
            </div>
          </div>
          <div className="mt-5 flex flex-col gap-2 sm:flex-row">
            {d.pay?.url && !paid && (
              <Button href={d.pay.url} size="lg" className="sm:min-w-44"><CreditCard /> Pay {formatMoney(d.pay.amount, 'BDT')} online</Button>
            )}
            {/* Envo / NCOM: paid inside the product (signed in there), never to the bank. */}
            {d.productPay && !paid && (
              <Button href={d.productPay.url} size="lg" className="sm:min-w-44"><CreditCard /> Pay {formatMoney(d.productPay.amount, 'BDT')} in {d.productPay.label}</Button>
            )}
            <Button variant="outline" size="lg" onClick={download} className={cn(!((d.pay?.url || d.productPay) && !paid) && 'sm:min-w-44')}><Download /> Download PDF</Button>
          </div>
          {d.productPay && !paid && <p className="mt-2 text-xs text-muted-foreground">Sign in to your {d.productPay.label} account to pay with bKash, Nagad, Rocket or card.</p>}
          {d.pay?.url && !paid && <p className="mt-2 text-xs text-muted-foreground">bKash, Nagad, cards and net banking, processed securely by Enfinito Pay. The gateway may add a small processing fee; the invoice is credited with {formatMoney(d.pay.amount, 'BDT')}.</p>}
        </div>

        {isInvoice && !paid && d.paymentDetails && <PaymentDetails details={d.paymentDetails} number={number} />}

        <Paper>
          {isInvoice
            ? <InvoicePrintView invoice={inv} payments={d.payments ?? []} company={d.company ?? {}} />
            : <QuotationPrintView quotation={q} company={d.company ?? {}} ventures={d.ventures ?? []} />}
        </Paper>

        <p className="pb-4 text-center text-xs text-muted-foreground print:hidden">
          {d.company?.name || 'Enfinito'}{d.company?.phone ? ` · ${d.company.phone}` : ''}{d.company?.email ? ` · ${d.company.email}` : ''}
        </p>
      </div>
    </main>
  )
}

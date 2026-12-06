'use client'

import Image from 'next/image'
import { isVatInvoice, taxableValueOf, invoiceVatLabel } from '@/lib/invoiceTotals'
import { paymentSettlement, paymentMethodLabel, settlementParts } from '@/lib/paymentSettlement'
import { BIN_REGEX } from '@/lib/tax/catalog'
import { BENGALI_FONT_CSS } from '@/lib/printFonts'
import { ventureTotals } from '@/lib/units'

// Shared, print-ready invoice layout used by BOTH the admin invoice detail page
// and the client invoice detail page, so the two always render identically.

const STATUS_LABELS = {
  DRAFT:          'Draft',
  SENT:           'Sent',
  PARTIALLY_PAID: 'Partially Paid',
  PAID:           'Paid',
  OVERDUE:        'Overdue',
  CANCELLED:      'Cancelled',
}

const fmtDate = (d) =>
  d ? new Date(d).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : '—'

const fmtNum = (v) => (Number(v) || 0).toLocaleString('en-BD', { minimumFractionDigits: 2 })

/**
 * Buyer BIN for an invoice: issue-time snapshot → client BIN → a legacy VAT
 * number that is shaped like a BIN (a masked value is never printed).
 */
export function buyerBinOf(invoice) {
  const client = invoice?.clientId && typeof invoice.clientId === 'object' ? invoice.clientId : null
  if (invoice?.buyer?.bin) return invoice.buyer.bin
  if (client?.bin && !String(client.bin).includes('••')) return client.bin
  const legacy = client?.vatNumber ? String(client.vatNumber).replace(/\s/g, '') : ''
  return legacy && BIN_REGEX.test(legacy) ? client.vatNumber : null
}

// Opens the on-screen invoice (#invoice-print, rendered by InvoicePrintView) in a
// print window and triggers the browser print / save-as-PDF dialog. Both the admin
// and client invoice pages call this, so the printed output is byte-identical to
// the invoice shown on the page — no separate server-rendered template to drift.
export function openInvoicePrint(invoiceNumber) {
  const el = document.getElementById('invoice-print')
  if (!el) return
  const win = window.open('', '_blank')
  if (!win) return
  win.document.write(`<!DOCTYPE html><html><head><meta charset="utf-8"/>
    <base href="${window.location.origin}/" />
    <title>Invoice ${invoiceNumber ?? ''}</title>
    <style>
      @import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&display=swap');
      ${BENGALI_FONT_CSS}
      * { box-sizing: border-box; margin: 0; padding: 0; }
      body { font-family: 'Inter','Segoe UI',var(--font-bengali),sans-serif; background:#fff; }
      @page { margin: 0; size: A4; }
    </style>
  </head><body>${el.outerHTML}</body></html>`)
  win.document.close()
  win.focus()
  setTimeout(() => { win.print(); win.close() }, 500)
}

export default function InvoicePrintView({ invoice, payments = [], company = {} }) {
  const client     = invoice.clientId
  const user       = client?.userId
  const paidAmount = invoice.paidAmount ?? 0
  const subtotal   = invoice.subtotal   ?? 0
  const discount   = invoice.discount   ?? 0
  const taxAmount  = invoice.taxAmount  ?? 0
  const total      = invoice.total      ?? 0
  const balance    = Math.max(0, total - paidAmount)
  const cur        = invoice.currency   ?? 'BDT'
  const statusLabel = STATUS_LABELS[invoice.status] ?? STATUS_LABELS.DRAFT

  // VAT (Mushak) details — only for VAT invoices; legacy invoices render as before.
  const showVat      = isVatInvoice(invoice)
  const vatAmount    = Number(invoice.vatAmount) || 0
  const sdAmount     = Number(invoice.sdAmount)  || 0
  const taxableValue = taxableValueOf(invoice)
  const showSdCol    = showVat && (sdAmount > 0 || (invoice.items ?? []).some(i => (Number(i?.sdAmount) || 0) > 0))
  const sellerBin    = invoice.seller?.bin || company.bin || null
  const sellerTin    = company.tin || null
  const buyerBin     = buyerBinOf(invoice)
  const destination  = invoice.deliveryDestination || null

  // Settlement breakdown: paidAmount = cash + VDS + TDS withheld by the client + credit notes.
  const withheldVds  = Number(invoice.withheldVds)    || 0
  const withheldTds  = Number(invoice.withheldTds)    || 0
  const credited     = Number(invoice.creditedAmount) || 0
  // Debit notes (Mushak-6.8) raise the total by their gross amount (value + VAT +
  // SD) but leave subtotal / VAT as invoiced — a row explains the difference.
  const debited      = Number(invoice.debitedAmount)  || 0
  const hasBreakdown = withheldVds + withheldTds + credited > 0.005
  const cashReceived = Math.max(0, paidAmount - withheldVds - withheldTds - credited)

  // Ventures that do this invoice's work: each line names its own (multi-venture
  // projects; `ventureLabel` is kept on the line as it was when the invoice was
  // saved), else the project's venture. Two or more ⇒ a subtotal per venture.
  const invoiceProject = (invoice.projectId && typeof invoice.projectId === 'object' ? invoice.projectId : null) ?? invoice.projectIds?.[0] ?? null
  const byVenture = ventureTotals(invoice.items, { fallbackVenture: invoiceProject?.venture ?? null })
    .filter(v => v.venture)
  const showVentureSplit = byVenture.length > 1

  const isBDT = cur === 'BDT'
  const curSymbol = isBDT ? '৳' : cur
  const Sym = () => isBDT
    ? <span style={{ fontFamily: 'var(--font-bengali), serif', fontSize: '1.05em', lineHeight: 1 }}>৳</span>
    : <span>{cur}</span>

  const accent = {
    PAID: '#16a34a', PARTIALLY_PAID: '#d97706', OVERDUE: '#dc2626',
    SENT: '#2563eb', DRAFT: '#64748b', CANCELLED: '#94a3b8',
  }[invoice.status] ?? '#2563eb'

  const TH = (extra = {}) => ({
    padding: '7px 16px', fontSize: 10, fontWeight: 600,
    textTransform: 'uppercase', letterSpacing: '0.07em',
    color: '#64748b', borderBottom: '1px solid #e2e8f0',
    background: '#fff', ...extra,
  })
  const TD = (extra = {}) => ({
    padding: '8px 16px', fontSize: 12.5, color: '#334155',
    borderBottom: '1px solid #f1f5f9', verticalAlign: 'top', ...extra,
  })

  return (
    <div id="invoice-print" style={{
      fontFamily: "'Inter', 'Segoe UI', var(--font-bengali), sans-serif",
      background: '#ffffff', padding: '36px 56px',
      maxWidth: 820, margin: '0 auto',
    }}>

      {/* ── HEADER ── */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 24 }}>
        <div>
          <Image src="/en-logo.png" alt={company.name || 'Logo'} width={120} height={38} style={{ objectFit: 'contain', display: 'block', marginBottom: 7 }} />
          {company.name    && <p style={{ margin: '0 0 2px', fontSize: 13, fontWeight: 700, color: '#0f172a' }}>{company.name}</p>}
          {company.address && <p style={{ margin: '0 0 2px', fontSize: 11, color: '#64748b' }}>{company.address}</p>}
          {(company.phone || company.email) && (
            <p style={{ margin: '0 0 2px', fontSize: 11, color: '#64748b' }}>
              {[company.phone, company.email].filter(Boolean).join(' – ')}
            </p>
          )}
          {company.website && <p style={{ margin: 0, fontSize: 11, color: '#64748b' }}>{company.website}</p>}
          {(sellerBin || sellerTin) && (
            <p style={{ margin: '3px 0 0', fontSize: 11, color: '#475569', fontWeight: 600 }}>
              {[sellerBin && `BIN: ${sellerBin}`, sellerTin && `TIN: ${sellerTin}`].filter(Boolean).join('  ·  ')}
            </p>
          )}
        </div>
        <div style={{ textAlign: 'right' }}>
          <p style={{ margin: 0, fontSize: 26, fontWeight: 700, color: '#0f172a', letterSpacing: '-0.5px' }}>Invoice</p>
          <p style={{ margin: '4px 0 0', fontSize: 13, fontWeight: 700, color: '#94a3b8' }}>
            Invoice No: <strong style={{ color: accent, fontWeight: 700 }}>{invoice.invoiceNumber}</strong>
          </p>
          <div style={{ marginTop: 10, display: 'flex', flexDirection: 'column', gap: 3, alignItems: 'flex-end' }}>
            {[
              { label: 'Issued', value: fmtDate(invoice.issueDate) },
              { label: 'Due',    value: fmtDate(invoice.dueDate) },
            ].map(row => (
              <div key={row.label} style={{ display: 'flex', gap: 6, alignItems: 'baseline' }}>
                <span style={{ fontSize: 11, color: '#94a3b8', minWidth: 36, textAlign: 'right' }}>{row.label}</span>
                <strong style={{ fontSize: 11, color: '#475569', minWidth: 80, textAlign: 'left' }}>{row.value}</strong>
              </div>
            ))}
          </div>
          <p style={{ margin: '10px 0 0', fontSize: 13, fontWeight: 700, color: '#94a3b8' }}>
            Invoice Status: <strong style={{ color: accent, fontWeight: 700 }}>{statusLabel}</strong>
          </p>
        </div>
      </div>

      {/* ── DIVIDER ── */}
      <div style={{ height: 1, background: '#e2e8f0', marginBottom: 20 }} />

      {/* ── INVOICED TO ── */}
      <div style={{ marginBottom: 20 }}>
        <p style={{ margin: '0 0 10px', fontSize: 10, fontWeight: 600, letterSpacing: '0.1em', textTransform: 'uppercase', color: '#94a3b8' }}>Invoiced To</p>
        <p style={{ margin: '0 0 2px', fontSize: 13, fontWeight: 700, color: '#0f172a' }}>
          {client?.company ?? user?.name ?? '—'}
          {client?.clientCode && (
            <span style={{ fontSize: 11, fontWeight: 400, color: '#94a3b8', marginLeft: 6 }}>
              (Client ID: #{client.clientCode})
            </span>
          )}
        </p>
        {user?.name          && <p style={{ margin: '0 0 1px', fontSize: 11, fontWeight: 700, color: '#64748b' }}>{user.name}</p>}
        {client?.designation && <p style={{ margin: '0 0 2px', fontSize: 11, fontWeight: 400, color: '#64748b' }}>{client.designation}</p>}
        {(client?.address || client?.city || client?.country) && (
          <p style={{ margin: '0 0 2px', fontSize: 11, color: '#64748b' }}>
            {[client.address, client.city, client.country].filter(Boolean).join(', ')}
          </p>
        )}
        {user?.phone && <p style={{ margin: 0, fontSize: 11, color: '#64748b' }}>Phone: {user.phone}</p>}
        {buyerBin && <p style={{ margin: '2px 0 0', fontSize: 11, color: '#475569', fontWeight: 600 }}>BIN: {buyerBin}</p>}
        {showVat && destination && (
          <p style={{ margin: '2px 0 0', fontSize: 11, color: '#64748b' }}>Delivery destination: {destination}</p>
        )}
      </div>

      {/* ── ITEMS TABLE ── */}
      <table style={{ width: '100%', borderCollapse: 'collapse', marginBottom: 0 }}>
        <thead>
          <tr>
            <th style={TH({ textAlign: 'left',   borderTop: '2px solid #0f172a', paddingLeft: 0 })}>ID</th>
            <th style={TH({ textAlign: 'left',   borderTop: '2px solid #0f172a' })}>Description</th>
            <th style={TH({ textAlign: 'center', borderTop: '2px solid #0f172a' })}>Qty</th>
            <th style={TH({ textAlign: 'right',  borderTop: '2px solid #0f172a', whiteSpace: 'nowrap' })}>Unit Price</th>
            <th style={TH({ textAlign: 'right',  borderTop: '2px solid #0f172a', whiteSpace: 'nowrap', ...(showVat ? {} : { paddingRight: 0 }) })}>Amount</th>
            {showSdCol && <th style={TH({ textAlign: 'right', borderTop: '2px solid #0f172a', whiteSpace: 'nowrap', padding: '7px 8px' })}>SD</th>}
            {showVat && <th style={TH({ textAlign: 'center', borderTop: '2px solid #0f172a', whiteSpace: 'nowrap', padding: '7px 8px' })}>VAT %</th>}
            {showVat && <th style={TH({ textAlign: 'right', borderTop: '2px solid #0f172a', paddingRight: 0, whiteSpace: 'nowrap' })}>VAT</th>}
          </tr>
        </thead>
        <tbody>
          {invoice.items?.map((item, i) => {
            const projectMatch = item.description?.match(/^\[([^\]]+)\]/)
            const projectCode  = projectMatch
              ? projectMatch[1]
              : (invoice.projectId?.projectCode ?? invoice.projectIds?.[i]?.projectCode ?? invoice.projectIds?.[0]?.projectCode ?? '—')
            const rawDesc  = projectMatch
              ? item.description.slice(projectMatch[0].length).trim()
              : (item.description ?? '')
            const splitMatch = rawDesc.match(/^([^—\n]+?)(?:\s*—\s*|\n)([\s\S]*)$/)
            const descTitle  = splitMatch ? splitMatch[1].trim() : rawDesc
            const descDetail = splitMatch ? splitMatch[2].trim() : ''
            const project = (invoice.projectId && typeof invoice.projectId === 'object' ? invoice.projectId : null) ?? invoice.projectIds?.[i] ?? invoice.projectIds?.[0]
            const venture = item.ventureLabel || item.venture || project?.venture
            return (
              <tr key={i}>
                <td style={TD({ paddingLeft: 0, fontSize: 12, fontWeight: 500, color: '#334155', whiteSpace: 'nowrap' })}>
                  #{projectCode}
                </td>
                <td style={TD({})}>
                  {venture && <p style={{ margin: '0 0 2px', fontSize: 10, fontWeight: 500, color: '#94a3b8', lineHeight: 1.3, textTransform: 'uppercase', letterSpacing: '0.06em' }}>{venture}</p>}
                  <p style={{ margin: 0, fontSize: 13, fontWeight: 600, color: '#0f172a', lineHeight: 1.4 }}>{descTitle}</p>
                  {descDetail && <p style={{ margin: '3px 0 0', fontSize: 10, fontWeight: 400, color: '#64748b', lineHeight: 1.6 }}>{descDetail}</p>}
                </td>
                <td style={TD({ textAlign: 'center', color: '#64748b', whiteSpace: 'nowrap' })}>
                  {item.quantity}{item.unit ? <span style={{ fontSize: 10, color: '#94a3b8' }}>&nbsp;{item.unit}</span> : null}
                </td>
                <td style={TD({ textAlign: 'right', color: '#64748b', whiteSpace: 'nowrap' })}>
                  <Sym />&nbsp;{Number(item.rate).toLocaleString('en-BD', { minimumFractionDigits: 2 })}
                </td>
                <td style={TD({ textAlign: 'right', fontWeight: 700, color: '#0f172a', whiteSpace: 'nowrap', ...(showVat ? {} : { paddingRight: 0 }) })}>
                  <Sym />&nbsp;{(Number(item.quantity) * Number(item.rate)).toLocaleString('en-BD', { minimumFractionDigits: 2 })}
                </td>
                {showSdCol && (
                  <td style={TD({ textAlign: 'right', color: '#64748b', whiteSpace: 'nowrap', padding: '8px 8px' })}>
                    {(Number(item.sdAmount) || 0) > 0 ? <><Sym />&nbsp;{fmtNum(item.sdAmount)}</> : '—'}
                  </td>
                )}
                {showVat && (
                  <td style={TD({ textAlign: 'center', color: '#64748b', whiteSpace: 'nowrap', padding: '8px 8px' })}>
                    {Number(item.vatRate) || 0}%
                  </td>
                )}
                {showVat && (
                  <td style={TD({ textAlign: 'right', paddingRight: 0, color: '#334155', whiteSpace: 'nowrap' })}>
                    <Sym />&nbsp;{fmtNum(item.vatAmount)}
                  </td>
                )}
              </tr>
            )
          })}
        </tbody>
      </table>

      {/* ── TOTALS ── (with the subtotal of each venture when several did the work) */}
      <div style={{ display: 'flex', justifyContent: showVentureSplit ? 'space-between' : 'flex-end', alignItems: 'flex-start', gap: 24, marginBottom: 20 }}>
        {showVentureSplit && (
          <div style={{ width: 260, paddingTop: 12 }}>
            <p style={{ margin: '0 0 6px', fontSize: 10, fontWeight: 600, letterSpacing: '0.1em', textTransform: 'uppercase', color: '#94a3b8' }}>By venture</p>
            {byVenture.map(v => (
              <div key={v.venture} style={{ display: 'flex', justifyContent: 'space-between', padding: '4px 0', borderBottom: '1px solid #f1f5f9' }}>
                <span style={{ fontSize: 12, color: '#334155' }}>{v.label}</span>
                <span style={{ fontSize: 12, color: '#334155', fontWeight: 500 }}><Sym />&nbsp;{fmtNum(v.amount)}</span>
              </div>
            ))}
            {(discount > 0 || showVat) && (
              <p style={{ margin: '5px 0 0', fontSize: 10, color: '#94a3b8' }}>
                Line amounts{discount > 0 ? ' before discount' : ''}{discount > 0 && showVat ? ' and' : ''}{showVat ? ' excluding VAT' : ''}.
              </p>
            )}
          </div>
        )}
        <div style={{ width: 280 }}>
          <div style={{ height: 2, background: '#0f172a', marginBottom: 0 }} />
          {[
            { label: 'Sub Total',   n: subtotal,  prefix: '',  show: true,          valueColor: '#334155' },
            { label: 'Discount',    n: discount,  prefix: '−', show: discount > 0,  valueColor: '#ef4444' },
            { label: 'Taxable value', n: taxableValue, prefix: '', show: showVat, valueColor: '#334155' },
            { label: 'SD',          n: sdAmount,  prefix: '',  show: showVat && sdAmount > 0, valueColor: '#334155' },
            { label: invoiceVatLabel(invoice), n: vatAmount, prefix: '', show: showVat, valueColor: '#334155' },
            { label: `MFS Charge (${invoice.taxRate ?? 0}%)`, n: taxAmount, prefix: '', show: taxAmount > 0, valueColor: '#334155' },
            { label: showVat ? 'Debit notes (Mushak-6.8, incl. VAT)' : 'Debit notes', n: debited, prefix: '+', show: debited > 0, valueColor: '#334155' },
          ].filter(r => r.show).map((row, i) => (
            <div key={i} style={{ display: 'flex', justifyContent: 'space-between', padding: '5px 0', borderBottom: '1px solid #f1f5f9' }}>
              <span style={{ fontSize: 12, color: '#64748b' }}>{row.label}</span>
              <span style={{ fontSize: 12, color: row.valueColor, fontWeight: 500 }}>
                {row.prefix}<Sym />&nbsp;{(row.n ?? 0).toLocaleString('en-BD', { minimumFractionDigits: 2 })}
              </span>
            </div>
          ))}
          <div style={{ display: 'flex', justifyContent: 'space-between', padding: '7px 0', borderBottom: '1px solid #e2e8f0' }}>
            <span style={{ fontSize: 13, fontWeight: 700, color: '#0f172a' }}>Payable</span>
            <span style={{ fontSize: 13, fontWeight: 700, color: '#0f172a' }}><Sym />&nbsp;{(total).toLocaleString('en-BD', { minimumFractionDigits: 2 })}</span>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', padding: '5px 0', borderBottom: '1px solid #f1f5f9' }}>
            <span style={{ fontSize: 12, color: '#16a34a', fontWeight: 500 }}>{hasBreakdown ? 'Paid / settled' : 'Paid'}</span>
            <span style={{ fontSize: 12, color: '#16a34a', fontWeight: 500 }}>−<Sym />&nbsp;{(paidAmount).toLocaleString('en-BD', { minimumFractionDigits: 2 })}</span>
          </div>
          {hasBreakdown && [
            { label: 'Received',                      n: cashReceived, show: true },
            { label: 'VAT deducted at source (VDS)',  n: withheldVds,  show: withheldVds > 0 },
            { label: 'Income tax deducted (TDS/AIT)', n: withheldTds,  show: withheldTds > 0 },
            { label: 'Credit notes',                  n: credited,     show: credited > 0 },
          ].filter(r => r.show).map(r => (
            <div key={r.label} style={{ display: 'flex', justifyContent: 'space-between', padding: '2px 0 2px 10px' }}>
              <span style={{ fontSize: 10.5, color: '#64748b' }}>{r.label}</span>
              <span style={{ fontSize: 10.5, color: '#64748b' }}><Sym />&nbsp;{fmtNum(r.n)}</span>
            </div>
          ))}
          <div style={{ display: 'flex', justifyContent: 'space-between', padding: '9px 16px', marginTop: 3, marginLeft: -16, marginRight: -16, borderRadius: 8, background: balance > 0.01 ? '#fef2f2' : '#f0fdf4' }}>
            <span style={{ fontSize: 14, fontWeight: 800, color: balance > 0.01 ? '#dc2626' : '#16a34a' }}>Due</span>
            <span style={{ fontSize: 14, fontWeight: 800, color: balance > 0.01 ? '#dc2626' : '#16a34a' }}><Sym />&nbsp;{(balance).toLocaleString('en-BD', { minimumFractionDigits: 2 })}</span>
          </div>
        </div>
      </div>

      {/* ── TRANSACTIONS ── */}
      {payments.length > 0 && (
        <div style={{ marginBottom: 16 }}>
          <p style={{ margin: '0 0 8px', fontSize: 10, fontWeight: 600, letterSpacing: '0.1em', textTransform: 'uppercase', color: '#94a3b8' }}>Transaction Details</p>
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead>
              <tr>
                <th style={TH({ textAlign: 'left',   paddingLeft: 0, borderTop: '2px solid #0f172a' })}>Date</th>
                <th style={TH({ textAlign: 'left',   borderTop: '2px solid #0f172a' })}>Gateway / Method</th>
                <th style={TH({ textAlign: 'center', borderTop: '2px solid #0f172a' })}>Transaction ID</th>
                <th style={TH({ textAlign: 'right',  paddingRight: 0, borderTop: '2px solid #0f172a' })}>Amount Settled</th>
              </tr>
            </thead>
            <tbody>
              {payments.map((p, i) => {
                // What the payment settled (cash + VDS + TDS withheld at source), so
                // the rows add up to "Paid / settled"; a withholding-only row has no cash.
                const s = paymentSettlement(p)
                return (
                  <tr key={i}>
                    <td style={TD({ paddingLeft: 0 })}>{fmtDate(p.paymentDate ?? p.createdAt)}</td>
                    <td style={TD()}>
                      {paymentMethodLabel(p.paymentMethod)}
                      {s.hasWithholding && (
                        <span style={{ display: 'block', marginTop: 2, fontSize: 10.5, color: '#64748b' }}>
                          {settlementParts(s).map(([k, v]) => `${k} ${curSymbol} ${fmtNum(v)}`).join(' · ')}
                        </span>
                      )}
                      {s.customerPaid !== null && (
                        <span style={{ display: 'block', marginTop: 2, fontSize: 10.5, color: '#64748b' }}>
                          PayStation fee {curSymbol} {fmtNum(s.processingFee)} · Total charged {curSymbol} {fmtNum(s.customerPaid)}
                        </span>
                      )}
                    </td>
                    <td style={TD({ textAlign: 'center', fontFamily: 'monospace', fontSize: 11 })}>{p.transactionId?.txnId ?? p.txnId ?? '—'}</td>
                    <td style={TD({ textAlign: 'right', paddingRight: 0, color: '#16a34a', fontWeight: 600 })}><Sym />&nbsp;{fmtNum(s.settled)}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* ── NOTES / TERMS ── */}
      {(invoice.notes || invoice.terms) && (
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16, marginBottom: 16 }}>
          {invoice.notes && (
            <div>
              <p style={{ margin: '0 0 6px', fontSize: 10, fontWeight: 600, letterSpacing: '0.1em', textTransform: 'uppercase', color: '#94a3b8' }}>Notes</p>
              <p style={{ margin: 0, fontSize: 11, color: '#475569', lineHeight: 1.7 }}>{invoice.notes}</p>
            </div>
          )}
          {invoice.terms && (
            <div>
              <p style={{ margin: '0 0 6px', fontSize: 10, fontWeight: 600, letterSpacing: '0.1em', textTransform: 'uppercase', color: '#94a3b8' }}>Payment Terms</p>
              <p style={{ margin: 0, fontSize: 11, color: '#475569', lineHeight: 1.7 }}>{invoice.terms}</p>
            </div>
          )}
        </div>
      )}

      {/* ── SYSTEM NOTE ── */}
      <div style={{ borderTop: '1px solid #f1f5f9', paddingTop: 16, marginBottom: 20, textAlign: 'center' }}>
        <p style={{ margin: 0, fontSize: 11, color: '#64748b', lineHeight: 1.8 }}>
          This is a system generated invoice. No signature is required.
        </p>
      </div>

      {/* ── FOOTER ── */}
      <div style={{ borderTop: '1px solid #e2e8f0', paddingTop: 12, textAlign: 'center' }}>
        <p style={{ margin: '0 0 3px', fontSize: 11, color: '#94a3b8' }}>
          Generated on {new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })} –{' '}
          {new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}
        </p>
        {company.name && (
          <p style={{ margin: 0, fontSize: 10, color: '#cbd5e1', letterSpacing: '0.04em' }}>
            {company.name}
          </p>
        )}
      </div>
    </div>
  )
}

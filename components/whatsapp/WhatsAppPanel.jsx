'use client'

/**
 * The WhatsApp card on an invoice or a quotation: send the invoice, payment details,
 * a reminder, "slip received", the paid invoice (or the quotation) to the client on
 * WhatsApp, see each message's text before it goes, and follow what was sent —
 * by staff or automatically — until it is delivered and read, with the client's replies.
 */
import { useCallback, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import toast from 'react-hot-toast'
import { MessageCircle, Send, ChevronDown, ChevronUp, ExternalLink, Zap, CheckCheck, Check, Clock, AlertCircle, CornerDownLeft, BellRing } from 'lucide-react'
import { cn } from '@/lib/utils'
import Button from '@/components/ui/Button'
import Badge from '@/components/ui/Badge'
import Modal, { ModalFooter } from '@/components/ui/Modal'
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/Card'
import { Input, Field } from '@/components/ui/Input'

const fmtWhen = (d) => d ? new Date(d).toLocaleString('en-GB', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Dhaka' }) : ''
const fmtDay = (d) => d ? new Date(d).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'Asia/Dhaka' }) : ''

const STATUS = {
  QUEUED:   { label: 'Queued',    variant: 'warning', icon: Clock },
  SENDING:  { label: 'Sending',   variant: 'default', icon: Clock },
  SENT:     { label: 'Sent',      variant: 'primary', icon: Check },
  DELIVERED:{ label: 'Delivered', variant: 'teal',    icon: CheckCheck },
  READ:     { label: 'Read',      variant: 'success', icon: CheckCheck },
  FAILED:   { label: 'Failed',    variant: 'danger',  icon: AlertCircle },
  SKIPPED:  { label: 'Not sent',  variant: 'default', icon: AlertCircle },
  RECEIVED: { label: 'Reply',     variant: 'purple',  icon: CornerDownLeft },
}

async function api(url, opts) {
  const res = await fetch(url, opts)
  const j = await res.json().catch(() => ({}))
  if (!res.ok) throw Object.assign(new Error(j.error || `Request failed (${res.status})`), { data: j.data })
  return j
}

/** WhatsApp's *bold*, kept as the client sees it. */
function WaText({ text }) {
  const parts = String(text ?? '').split(/(\*[^*\n]+\*)/g)
  return parts.map((p, i) => (/^\*[^*\n]+\*$/.test(p) ? <strong key={i} className="font-semibold">{p.slice(1, -1)}</strong> : <span key={i}>{p}</span>))
}

export function Bubble({ text, button, payButton = null, image = null }) {
  return (
    <div className="rounded-xl bg-[#efeae2] p-3">
      <div className="max-w-[92%] overflow-hidden rounded-lg rounded-tl-none bg-white text-[13px] leading-relaxed text-gray-900 shadow-xs">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {image && <img src={image} alt="Picture in the message" className="block w-full p-1 [border-radius:0.6rem]" />}
        <p className="whitespace-pre-wrap break-words px-3 py-2"><WaText text={text} /></p>
        {[button, payButton].filter(Boolean).map(b => (
          <p key={b} className="flex items-center justify-center gap-1.5 border-t border-gray-100 px-3 py-2 text-[13px] font-medium text-[#0b7cba]">
            <ExternalLink className="size-3.5" /> {b}
          </p>
        ))}
      </div>
    </div>
  )
}

function SendDialog({ action, target, recipient, onClose, onSent }) {
  const [to, setTo] = useState('')
  const [sending, setSending] = useState(false)
  const needsNumber = !recipient?.number

  async function send(e) {
    e.preventDefault()
    setSending(true)
    try {
      const j = await api('/api/whatsapp/send', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ kind: action.kind, ...target, to: to.trim() || null }),
      })
      toast.success(`${action.template} sent on WhatsApp to ${j.data?.number ?? 'the client'}`)
      onSent()
      onClose()
    } catch (err) {
      toast.error(err.message)
      if (err.data) onSent()
    } finally { setSending(false) }
  }

  return (
    <Modal open onOpenChange={o => { if (!o && !sending) onClose() }} title={`${action.label} on WhatsApp`}
      description={recipient?.number ? `To ${recipient.name ? `${recipient.name}, ` : ''}${recipient.number}` : 'The client has no phone number on record.'}>
      <form onSubmit={send} className="space-y-4">
        <Bubble text={action.preview} button={action.button} payButton={action.payButton} />
        <Field label={needsNumber ? 'WhatsApp number' : 'Send to another number (optional)'}
          hint={needsNumber ? 'With the country code for numbers outside Bangladesh.' : 'Leave empty to use the client’s number.'}>
          <Input type="tel" value={to} onChange={e => setTo(e.target.value)} placeholder="01712345678" required={needsNumber} autoFocus={needsNumber} />
        </Field>
        <ModalFooter>
          <Button variant="outline" onClick={onClose} disabled={sending}>Cancel</Button>
          <Button type="submit" loading={sending}>{!sending && <Send />} Send</Button>
        </ModalFooter>
      </form>
    </Modal>
  )
}

export function MessageRow({ m, showDoc = false }) {
  const [open, setOpen] = useState(false)
  const st = STATUS[m.status] ?? { label: m.status, variant: 'default', icon: Clock }
  const inbound = m.direction === 'IN'
  const when = m.readAt ?? m.deliveredAt ?? m.sentAt ?? m.createdAt
  return (
    <div className={cn('px-4 py-2.5', inbound && 'bg-violet-50/40')}>
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <div className="flex min-w-0 flex-wrap items-center gap-1.5">
          <span className="text-sm font-medium text-gray-900">{m.label}</span>
          {m.trigger === 'AUTO' && <Badge variant="outline" className="gap-1"><Zap className="size-3" />Auto</Badge>}
          <Badge variant={st.variant}>{st.label}</Badge>
        </div>
        <span className="shrink-0 text-xs tabular-nums text-muted-foreground" title={fmtWhen(m.createdAt)}>{fmtWhen(when)}</span>
      </div>
      <p className="mt-0.5 text-xs text-muted-foreground">
        {inbound ? `From ${m.name ? `${m.name} · ` : ''}${m.number ?? ''}` : `To ${m.number ?? '—'}`}
        {m.by && !inbound ? ` · by ${m.by}` : ''}
        {m.status === 'QUEUED' && m.nextAttemptAt ? ` · tries again ${fmtWhen(m.nextAttemptAt)}` : ''}
        {showDoc && m.invoice && <> · <Link href={`/admin/invoices/${m.invoice.id}`} className="font-medium text-gray-700 hover:underline">{m.invoice.number}</Link></>}
        {showDoc && m.quotation && <> · <Link href={`/admin/quotations/${m.quotation.id}`} className="font-medium text-gray-700 hover:underline">{m.quotation.number}</Link></>}
      </p>
      {m.error && (m.status === 'FAILED' || m.status === 'SKIPPED' || m.status === 'QUEUED') && (
        <p className={cn('mt-1 text-xs', m.status === 'FAILED' ? 'text-red-600' : 'text-amber-700')}>{m.error}</p>
      )}
      {inbound ? (
        <p className="mt-1 whitespace-pre-wrap break-words rounded-md bg-white px-2.5 py-1.5 text-[13px] text-gray-800 ring-1 ring-gray-200/80">{m.text}</p>
      ) : m.text ? (
        <>
          <button type="button" onClick={() => setOpen(v => !v)} className="mt-1 inline-flex items-center gap-1 text-xs font-medium text-gray-500 hover:text-gray-900">
            {open ? <ChevronUp className="size-3.5" /> : <ChevronDown className="size-3.5" />} {open ? 'Hide message' : 'Show message'}
          </button>
          {open && <div className="mt-1.5"><Bubble text={m.text} /></div>}
        </>
      ) : null}
    </div>
  )
}

function reminderSummary(r) {
  if (!r?.enabled) return null
  const parts = []
  if (r.daysBefore > 0) parts.push(`${r.daysBefore} day${r.daysBefore === 1 ? '' : 's'} before the due date`)
  if (r.onDueDate) parts.push('on the due date')
  if (r.overdueMax > 0) {
    parts.push(r.overdueEvery > 0 && r.overdueMax > 1
      ? `the day after it, then every ${r.overdueEvery} days while unpaid (up to ${r.overdueMax})`
      : 'the day after it')
  }
  return parts.length ? `Reminders ${parts.join(', ')}` : null
}

/**
 * @param {{ invoiceId?: string, quotationId?: string, reloadKey?: any, onSent?: () => void }} props
 */
export default function WhatsAppPanel({ invoiceId = null, quotationId = null, reloadKey = null, onSent }) {
  const [d, setD] = useState(null)
  const [action, setAction] = useState(null)
  const [showAll, setShowAll] = useState(false)
  const qs = invoiceId ? `invoiceId=${invoiceId}` : `quotationId=${quotationId}`
  const target = useMemo(() => (invoiceId ? { invoiceId } : { quotationId }), [invoiceId, quotationId])

  const load = useCallback(() => {
    api(`/api/whatsapp/panel?${qs}`).then(j => setD(j.data)).catch(() => setD(null))
  }, [qs])
  useEffect(() => { load() }, [load, reloadKey])

  // While a message waits for "delivered" / "read", look again now and then.
  const waiting = d?.messages?.some(m => ['QUEUED', 'SENDING', 'SENT'].includes(m.status) && Date.now() - new Date(m.createdAt).getTime() < 15 * 60_000)
  useEffect(() => {
    if (!waiting) return
    const t = setInterval(load, 15_000)
    return () => clearInterval(t)
  }, [waiting, load])

  if (!d) return null
  if (!d.ready && d.messages.length === 0 && !d.canSetUp) return null

  const autoBits = d.auto
    ? (invoiceId && d.auto.product
        ? (d.auto.products
            ? [
                `the bill with Pay Now to ${d.auto.product} (30 minutes after it arrives, if still unpaid)`,
                d.auto.reminders?.enabled && d.auto.reminders.daysBefore > 0 && `a reminder ${d.auto.reminders.daysBefore} day${d.auto.reminders.daysBefore === 1 ? '' : 's'} before it is due`,
                'a confirmation of each payment',
              ].filter(Boolean)
            : [])
        : invoiceId
        ? [
            d.auto.invoiceOnIssue && 'the invoice when it is issued',
            d.auto.paymentReceived && 'a confirmation of each payment',
            d.auto.invoicePaid && 'the paid invoice',
            reminderSummary(d.auto.reminders)?.replace(/^Reminders/, 'reminders'),
          ].filter(Boolean)
        : [d.auto.quotationOnSend && 'the quotation when it is marked sent'].filter(Boolean))
    : []
  const messages = showAll ? d.messages : d.messages.slice(0, 5)

  return (
    <Card>
      {action && (
        <SendDialog action={action} target={target} recipient={d.recipient}
          onClose={() => setAction(null)} onSent={() => { load(); onSent?.() }} />
      )}
      <CardHeader>
        <div className="flex min-w-0 items-start gap-3">
          <div className="flex size-9 shrink-0 items-center justify-center rounded-lg border border-emerald-200 bg-emerald-50">
            <MessageCircle className="size-4 text-emerald-700" />
          </div>
          <div className="min-w-0">
            <CardTitle>WhatsApp</CardTitle>
            <CardDescription>
              {!d.ready ? 'Not connected'
                : d.recipient?.number ? <>To {d.recipient.name ? `${d.recipient.name}, ` : ''}<span className="tabular-nums">{d.recipient.number}</span></>
                  : 'The client has no phone number on record. You can type one when sending.'}
            </CardDescription>
          </div>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        {!d.ready ? (
          <p className="text-[13px] text-muted-foreground">
            WhatsApp Business is not connected, so nothing is sent.{' '}
            {d.canSetUp && <Link href="/admin/config?tab=whatsapp" className="font-medium text-gray-900 underline-offset-4 hover:underline">Connect it</Link>}
          </p>
        ) : (
          <>
            {d.canSend && d.actions.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {d.actions.map(a => (
                  <span key={a.kind} title={a.available ? undefined : a.reason}>
                    <Button variant={a.available && ['INVOICE', 'QUOTATION'].includes(a.kind) ? 'default' : 'outline'} size="sm"
                      disabled={!a.available} onClick={() => setAction(a)}>
                      {a.kind === 'DUE_REMINDER' || a.kind === 'OVERDUE_REMINDER' ? <BellRing /> : <Send />} {a.label}
                    </Button>
                  </span>
                ))}
              </div>
            )}
            {d.canSend && d.actions.some(a => !a.available && a.reason && /template/i.test(a.reason)) && (
              <p className="text-xs text-amber-700">{d.actions.find(a => !a.available && /template/i.test(a.reason ?? '')).reason}</p>
            )}
            {autoBits.length > 0 && (
              <p className="flex items-start gap-1.5 text-xs leading-relaxed text-muted-foreground">
                <Zap className="mt-px size-3.5 shrink-0" />
                <span>
                  Sent automatically: {autoBits.join('; ')}.
                  {d.auto?.next && <> Next reminder <span className="font-medium text-gray-700">{fmtDay(d.auto.next.date)}</span> from {d.auto.next.hour}:00.</>}
                </span>
              </p>
            )}
          </>
        )}

        {d.messages.length > 0 && (
          <div className="divide-y divide-gray-100 overflow-hidden rounded-lg border border-gray-200/80">
            {messages.map(m => <MessageRow key={m.id} m={m} />)}
            {d.messages.length > 5 && (
              <button type="button" onClick={() => setShowAll(v => !v)} className="w-full px-4 py-2 text-center text-xs font-medium text-gray-500 hover:bg-gray-50 hover:text-gray-900">
                {showAll ? 'Show fewer' : `Show all ${d.messages.length}`}
              </button>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  )
}

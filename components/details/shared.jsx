'use client'

import toast from 'react-hot-toast'
import Badge from '@/components/ui/Badge'

const STATES = {
  NONE:      { label: 'Never asked' },
  SENDING:   { label: 'Sending',       variant: 'default' },
  SENT:      { label: 'Sent',          variant: 'default' },
  DELIVERED: { label: 'Delivered',     variant: 'default' },
  READ:      { label: 'Read',          variant: 'primary' },
  COPIED:    { label: 'Link copied',   variant: 'default' },
  OPENED:    { label: 'Opened',        variant: 'primary' },
  PARTLY:    { label: 'Partly filled', variant: 'warning' },
  DONE:      { label: 'Filled in',     variant: 'success' },
  EXPIRED:   { label: 'Link expired',  variant: 'orange' },
  FAILED:    { label: 'Not sent',      variant: 'danger' },
}

const fmtDay = (d) => new Date(d).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'Asia/Dhaka' })

/** How far someone's latest details link got. */
export function LinkProgress({ progress }) {
  const s = STATES[progress?.state] ?? STATES.NONE
  if (!s.variant) return <span className="text-[13px] text-muted-foreground">{s.label}</span>
  return (
    <div>
      <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <Badge variant={s.variant}>{progress.state === 'DONE' && progress.unchanged ? 'Confirmed, no changes' : s.label}</Badge>
        {progress.at && <span className="whitespace-nowrap text-xs text-muted-foreground">{fmtDay(progress.at)}</span>}
      </span>
      {progress.state === 'FAILED' && progress.error && <p className="mt-1 max-w-[16rem] text-xs text-red-600">{progress.error}</p>}
    </div>
  )
}

/** Payout details as label / value pairs. `p` is a paymentMethod (numbers may be masked). */
export function payoutRows(p) {
  if (p?.method === 'BANK') {
    return [
      ['Bank', p.bank?.bankName], ['Account holder', p.bank?.accountName], ['Account number', p.bank?.accountNumber],
      ['Branch', p.bank?.branch], ['Routing number', p.bank?.routingNumber], ['SWIFT code', p.bank?.swiftCode],
    ].filter(r => r[1])
  }
  if (p?.method === 'BKASH') {
    return [
      ['bKash number', p.bkash?.accountNumber], ['Account holder', p.bkash?.accountName], ['Account type', p.bkash?.accountType],
    ].filter(r => r[1])
  }
  return []
}

export function PayoutRows({ payout }) {
  return (
    <dl className="grid grid-cols-1 gap-x-6 gap-y-4 sm:grid-cols-2">
      {payoutRows(payout).map(([label, value]) => (
        <div key={label} className="min-w-0">
          <dt className="text-[13px] text-muted-foreground">{label}</dt>
          <dd className="mt-0.5 break-words text-sm tabular-nums text-gray-900">{value}</dd>
        </div>
      ))}
    </dl>
  )
}

async function post(url, body) {
  const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  const j = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(j.error || 'Something went wrong')
  return j.data
}

/** Send each person a new link on WhatsApp: { sent, results: [{ name, ok, error }] }. */
export const sendDetailsLinks = (people) => post('/api/details-requests', { people: people.map(p => ({ kind: p.kind, id: p.id })) })

/** Copy the person's link to the clipboard. */
export async function copyDetailsLink(person) {
  try {
    const { url } = await post('/api/details-requests/link', { kind: person.kind, id: person.id })
    try {
      await navigator.clipboard.writeText(url)
      toast.success('Link copied. Share it only with this person')
    } catch {
      // The browser refused clipboard access: show the link so it can be copied by hand.
      window.prompt('Copy this link and share it only with this person', url)
    }
    return true
  } catch (err) { toast.error(err.message); return false }
}

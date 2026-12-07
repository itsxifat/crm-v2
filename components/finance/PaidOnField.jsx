'use client'

import DatePicker from '@/components/ui/DatePicker'
import { Label } from '@/components/ui/Input'
import { dhakaDayKey } from '@/lib/dhakaTime'
import { cn } from '@/lib/utils'

const fmtDay = (d) => (d ? new Date(d).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'Asia/Dhaka' }) : '')

/**
 * "Paid on" of a payment being recorded: the day the money left the account, as the
 * bank / bKash statement shows it. Starts empty so it is always a choice (the ledger
 * and the statements use it); Today and Yesterday are one click.
 *
 * @param {string}  value      'YYYY-MM-DD' or ''
 * @param {(day: string) => void} onChange
 * @param {string|Date} [dated]   the expense / bill date, shown for reference
 * @param {string}  [datedLabel]  what `dated` is ('expense', 'bill')
 * @param {boolean} [framed]      own bordered box (off inside an already framed panel)
 */
export default function PaidOnField({ value, onChange, dated = null, datedLabel = 'expense', framed = true, className }) {
  const today = dhakaDayKey()
  const yesterday = dhakaDayKey(new Date(Date.now() - 24 * 60 * 60 * 1000))
  const chip = (day, label) => (
    <button type="button" onClick={() => onChange(day)} aria-pressed={value === day}
      className={cn('h-9 rounded-lg border px-3 text-[13px] font-medium transition-colors',
        value === day ? 'border-gray-900 bg-gray-900 text-white' : 'border-gray-200 bg-white text-gray-700 hover:bg-gray-50')}>
      {label}
    </button>
  )
  return (
    <div className={cn(framed && 'rounded-lg border p-4', framed && (value ? 'border-gray-200' : 'border-amber-300 bg-amber-50/40'), className)}>
      <Label required>Paid on</Label>
      <div className="mt-1 flex flex-wrap items-center gap-2">
        <div className="w-52">
          <DatePicker value={value || null} onChange={v => onChange(v ?? '')} placeholder="Choose a date" />
        </div>
        {chip(today, 'Today')}
        {chip(yesterday, 'Yesterday')}
      </div>
      <p className="mt-1.5 text-xs text-muted-foreground">
        The day the money actually left the account, as on the bank statement — the ledger and statements use this date.
        {dated ? ` The ${datedLabel} itself is dated ${fmtDay(dated)}.` : ''}
      </p>
    </div>
  )
}

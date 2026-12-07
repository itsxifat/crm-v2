'use client'

import { paymentRounding, roundingText } from '@/lib/finance/rounding'
import { cn } from '@/lib/utils'

const fmtTk = (n) => `৳ ${(Number(n) || 0).toLocaleString('en-BD', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
const r2 = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100

/**
 * Whole-taka figures of a payment we make (lib/finance/rounding.js), as the server
 * will book them: `rule` is the finance setting (useMoneyAccounts().rounding),
 * `choice` the payer's override (null = follow the setting).
 * @returns {{ on: boolean, mode: string, hasPoisha: boolean, rounding: number, pay: number }}
 */
export function paymentRoundingFigures(net, rule, choice) {
  const on = choice ?? (rule?.payments ?? 'NEAREST') !== 'OFF'
  const mode = on ? ((rule?.payments ?? 'NEAREST') === 'OFF' ? 'NEAREST' : rule.payments) : 'OFF'
  const amount = r2(net)
  const rounding = paymentRounding(amount, mode)
  return { on, mode, hasPoisha: Math.abs(amount - Math.round(amount)) >= 0.005, rounding, pay: r2(amount + rounding) }
}

/**
 * "Round to whole taka" on a payment form: what the net payable comes to and what
 * will leave the account. Shown when the net has poisha; unticking pays the exact
 * amount (a card or bank debit that really carries the poisha).
 */
export default function RoundingChoice({ on, onChange, net, rounding, pay, className }) {
  return (
    <div className={cn('flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-lg border border-gray-200 px-4 py-3', className)}>
      <label className="flex cursor-pointer items-center gap-2 text-sm font-medium text-gray-900">
        <input type="checkbox" checked={on} onChange={e => onChange(e.target.checked)}
          className="size-4 rounded border-gray-300 text-gray-900 focus:ring-gray-900" />
        Round to whole taka
      </label>
      <p className="text-sm tabular-nums text-muted-foreground">
        {on && rounding ? (
          <>Net {fmtTk(net)} · rounding {roundingText(rounding)} · <span className="font-semibold text-gray-900">pay {fmtTk(pay)}</span></>
        ) : (
          <>Pay the exact <span className="font-semibold text-gray-900">{fmtTk(net)}</span></>
        )}
      </p>
      <p className="w-full text-xs text-muted-foreground">
        {on
          ? 'The account moves by the whole-taka amount and the poisha are booked as rounding. Untick it for a card or bank payment that really carries the poisha.'
          : 'The poisha are paid as they are — for a card or bank debit that shows them on the statement.'}
      </p>
    </div>
  )
}

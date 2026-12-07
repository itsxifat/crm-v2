/**
 * lib/finance/rounding.js — rounding of payments to whole taka (isomorphic).
 *
 * Cash, bKash and most bank payments move whole taka, while bills and invoices
 * (VAT, VDS, TDS, foreign-currency conversions) often come to poisha. Rounding
 * keeps the books on what really moved, so money accounts match their statements:
 *
 *  • Payments we make (Payment requests, purchase bills): the net payable is
 *    rounded by the `payments` rule — NEAREST (0.50 and up rounds up), UP, DOWN,
 *    or OFF (pay the exact amount). The payer can still turn it off for one
 *    payment (a card or bank debit that really carries poisha).
 *  • Payments we receive (invoice settlements): when a receipt leaves less than
 *    one taka due, or pays less than one taka too much, it settles the invoice in
 *    full (`receipts`, on by default).
 *
 * The difference is part of that payment's ledger entry: the cash is what moved,
 * the P&L takes the rounding with it (a cost paid 0.22 short costs 0.22 less;
 * a receipt 0.01 over earns 0.01 more), and Transaction.roundingBDT records it,
 * signed as cash moved − amount due.
 */

export const ROUNDING_MODES = [
  { value: 'NEAREST', label: 'To the nearest taka', hint: '0.50 and above rounds up — 268.22 → 268, 268.50 → 269' },
  { value: 'DOWN',    label: 'Always down',         hint: 'Drop the poisha — 268.90 → 268' },
  { value: 'UP',      label: 'Always up',           hint: 'Next whole taka — 268.10 → 269' },
  { value: 'OFF',     label: 'Off',                 hint: 'Pay the exact amount, poisha included' },
]
export const ROUNDING_MODE_VALUES = ROUNDING_MODES.map(m => m.value)

export const DEFAULT_ROUNDING = { payments: 'NEAREST', receipts: true }

/** A receipt within this much of the amount due settles it (strictly less than one taka). */
export const RECEIPT_ROUND_OFF_LIMIT = 1

const EPS = 0.005
const r2 = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100

/** The stored / API rounding settings with defaults filled in. */
export function roundingSettings(value) {
  const payments = String(value?.payments ?? '').toUpperCase()
  return {
    payments: ROUNDING_MODE_VALUES.includes(payments) ? payments : DEFAULT_ROUNDING.payments,
    receipts: typeof value?.receipts === 'boolean' ? value.receipts : DEFAULT_ROUNDING.receipts,
  }
}

/** `amount` in whole taka by `mode` (OFF ⇒ unchanged, to the poisha). */
export function roundTaka(amount, mode = 'NEAREST') {
  const a = r2(amount)
  if (!Number.isFinite(a)) return 0
  switch (mode) {
    case 'OFF':  return a
    case 'UP':   return Math.ceil(a - 1e-9)
    case 'DOWN': return Math.floor(a + 1e-9)
    default:     return Math.round(a)
  }
}

/**
 * Rounding of a payment we make: whole-taka amount − exact amount (negative when
 * the poisha are dropped: 268.22 → −0.22). 0 when nothing changes.
 */
export function paymentRounding(amount, mode = 'NEAREST') {
  const d = r2(roundTaka(amount, mode) - r2(amount))
  return Math.abs(d) < EPS ? 0 : d
}

/**
 * Rounding of a receipt: when what it settles (`settled`, cash + tax withheld)
 * is within one taka of what is due (`outstanding`) but not equal, the difference
 * settled − outstanding (negative: short by poisha, written off; positive: poisha
 * paid over). 0 otherwise — or when receipt rounding is off.
 */
export function receiptRounding(outstanding, settled, { enabled = true } = {}) {
  if (!enabled) return 0
  const due = r2(outstanding)
  if (!(due > EPS)) return 0
  const d = r2(r2(settled) - due)
  return Math.abs(d) >= EPS && Math.abs(d) < RECEIPT_ROUND_OFF_LIMIT ? d : 0
}

/** '−0.22' / '+0.01' for a rounding line. */
export function roundingText(value) {
  const v = r2(value)
  if (Math.abs(v) < EPS) return '0.00'
  return `${v < 0 ? '−' : '+'}${Math.abs(v).toFixed(2)}`
}

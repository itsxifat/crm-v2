'use client'

import { Plus, X } from 'lucide-react'
import UnitSelect from '@/components/finance/UnitSelect'
import { useConfig } from '@/lib/useConfig'
import { inputClass } from '@/components/ui/Input'
import { checkSplitInput } from '@/lib/units'
import { cn } from '@/lib/utils'

const round2 = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100
const money  = (n) => (Number(n) || 0).toLocaleString('en-BD', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

/** `total` shared evenly between `units`, to the paisa (the first takes the remainder). */
export function evenSplit(units, total) {
  const list = units.filter(Boolean)
  if (list.length === 0) return []
  const cents = Math.round((Number(total) || 0) * 100)
  const each  = Math.floor(cents / list.length)
  return list.map((unit, i) => ({
    unit,
    amount: String((each + (i === 0 ? cents - each * list.length : 0)) / 100),
  }))
}

/**
 * The split of a form, ready to send: rows with a unit or an amount, amounts
 * as numbers. `null` when the split is off.
 */
export function splitPayload(rows) {
  if (!Array.isArray(rows)) return null
  return rows
    .filter(r => r.unit || String(r.amount ?? '').trim())
    .map(r => ({ unit: r.unit, amount: Number(r.amount) }))
}

/**
 * First problem with a split before it is sent (same rules as the server,
 * lib/units checkSplitInput), or null.
 */
export function splitProblem(rows, total, config) {
  if (!Array.isArray(rows)) return null
  const payload = splitPayload(rows)
  if (payload.length < 2) return 'Add at least two ventures to the split, or turn the split off'
  if (new Set(payload.map(r => r.unit)).size < payload.length) return 'Each venture can appear once in the split'
  return checkSplitInput(payload, { total: Number(total) || 0, config: config ?? {} }).error ?? null
}

/**
 * "Split between ventures": divide an amount between ventures / products by
 * entering what each carries. Off ⇒ the form's single venture / product
 * applies. Controlled:
 *
 * @param {object}   props
 * @param {Array<{ unit: string, amount: string }>|null} props.rows  null = not split
 * @param {(rows: Array|null) => void} props.onChange
 * @param {number}   props.total        the amount being divided
 * @param {string[]} [props.suggested]  units to start the split with (e.g. the project's ventures)
 * @param {string}   [props.current]    the form's single unit, used when nothing is suggested
 * @param {string}   [props.currency='BDT']
 * @param {boolean}  [props.disabled]
 */
export default function UnitSplitField({ rows, onChange, total, suggested = [], current = '', currency = 'BDT', disabled = false }) {
  const { config } = useConfig()
  const on = Array.isArray(rows)
  const amount = Number(total) || 0
  const sym = currency === 'BDT' ? '৳' : currency

  function toggle(next) {
    if (!next) { onChange(null); return }
    const start = [...new Set((suggested.length > 1 ? suggested : [current || suggested[0] || '', '']))]
    onChange(start.length > 1 && start.every(Boolean)
      ? evenSplit(start, amount)
      : [{ unit: start[0] || '', amount: amount ? String(amount) : '' }, { unit: '', amount: '' }])
  }

  const update = (i, patch) => onChange(rows.map((r, j) => (j === i ? { ...r, ...patch } : r)))
  const remove = (i) => onChange(rows.filter((_, j) => j !== i))
  const add    = () => onChange([...rows, { unit: '', amount: '' }])

  const placed = on ? round2(rows.reduce((s, r) => s + (Number(r.amount) || 0), 0)) : 0
  const left   = round2(amount - placed)
  const units  = on ? rows.map(r => r.unit).filter(Boolean) : []

  return (
    <div className="space-y-2">
      <label className={cn('flex w-fit cursor-pointer select-none items-center gap-2 text-sm text-gray-700', disabled && 'cursor-not-allowed opacity-60')}>
        <input type="checkbox" checked={on} disabled={disabled} onChange={e => toggle(e.target.checked)}
          className="rounded border-gray-300" />
        Split between ventures
      </label>

      {on && (
        <div className="space-y-2 rounded-lg border border-gray-200 bg-gray-50/60 p-3">
          {rows.map((r, i) => (
            <div key={i} className="flex items-center gap-2">
              <UnitSelect value={r.unit} onChange={v => update(i, { unit: v ?? '' })}
                placeholder="Choose venture / product" className="min-w-0 flex-1" disabled={disabled}
                invalid={!!r.unit && units.indexOf(r.unit) !== i} />
              <div className="relative w-36 shrink-0">
                <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">{sym}</span>
                <input type="number" min="0" step="0.01" inputMode="decimal" value={r.amount}
                  onChange={e => update(i, { amount: e.target.value })}
                  onKeyDown={e => { if (e.key === '-' || e.key === 'e') e.preventDefault() }}
                  aria-label={`Amount for part ${i + 1}`} disabled={disabled}
                  className={cn(inputClass, 'pl-7 text-right tabular-nums')} placeholder="0.00" />
              </div>
              <button type="button" onClick={() => remove(i)} disabled={disabled || rows.length <= 2}
                aria-label="Remove this part"
                className="grid size-8 shrink-0 place-items-center rounded-md text-gray-400 hover:bg-gray-100 hover:text-gray-700 disabled:pointer-events-none disabled:opacity-30">
                <X className="size-4" />
              </button>
            </div>
          ))}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <div className="flex items-center gap-1">
              <button type="button" onClick={add} disabled={disabled}
                className="inline-flex items-center gap-1 rounded-md px-1.5 py-1 text-xs font-medium text-gray-700 hover:bg-gray-100">
                <Plus className="size-3.5" /> Add venture
              </button>
              {units.length > 1 && amount > 0 && (
                <button type="button" onClick={() => onChange(evenSplit(rows.map(r => r.unit), amount).concat(rows.filter(r => !r.unit)))}
                  disabled={disabled}
                  className="rounded-md px-1.5 py-1 text-xs font-medium text-gray-700 hover:bg-gray-100">
                  Split evenly
                </button>
              )}
            </div>
            <p className={cn('text-xs tabular-nums', Math.abs(left) < 0.005 ? 'text-muted-foreground' : 'text-amber-700')}>
              {Math.abs(left) < 0.005
                ? `${sym} ${money(placed)} placed — all of it`
                : left > 0
                  ? `${sym} ${money(left)} still to place`
                  : `${sym} ${money(-left)} more than the total`}
            </p>
          </div>
          {config && !config.ventures?.length && (
            <p className="text-xs text-amber-700">No ventures are set up — add them in Configuration.</p>
          )}
        </div>
      )}
    </div>
  )
}

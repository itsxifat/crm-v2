'use client'

import { useEffect, useState } from 'react'
import toast from 'react-hot-toast'
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/Card'
import { invalidateMoneyAccounts } from '@/components/finance/MoneyAccountSelect'
import { ROUNDING_MODES, roundingSettings } from '@/lib/finance/rounding'
import { cn } from '@/lib/utils'

/**
 * Configuration → Categories & payments: rounding to whole taka (finance setting
 * `rounding`, lib/finance/rounding.js). Each change saves at once. Hidden for people
 * who cannot read the finance settings; read-only for those who cannot manage money
 * accounts.
 */
export default function RoundingSettings() {
  const [value, setValue] = useState(null)
  const [canEdit, setCanEdit] = useState(false)
  const [hidden, setHidden] = useState(false)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    let alive = true
    fetch('/api/finance/settings', { cache: 'no-store' })
      .then(async r => {
        const j = await r.json().catch(() => ({}))
        if (!alive) return
        if (!r.ok) { setHidden(true); return }
        setValue(roundingSettings(j.data?.rounding))
        setCanEdit(!!j.meta?.canEdit?.rounding)
      })
      .catch(() => { if (alive) setHidden(true) })
    return () => { alive = false }
  }, [])

  async function save(patch) {
    if (!canEdit || saving) return
    const next = { ...value, ...patch }
    const prev = value
    setValue(next)
    setSaving(true)
    try {
      const res = await fetch('/api/finance/settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ rounding: next }),
      })
      const json = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(json.error || 'Could not save the rounding setting')
      setValue(roundingSettings(json.data?.rounding ?? next))
      invalidateMoneyAccounts()   // payment forms read the rule with the account list
      toast.success('Rounding saved')
    } catch (err) {
      setValue(prev)
      toast.error(err.message)
    } finally {
      setSaving(false)
    }
  }

  if (hidden) return null

  return (
    <Card>
      <CardHeader>
        <div>
          <CardTitle>Rounding to whole taka</CardTitle>
          <CardDescription>
            Cash, bKash and most bank payments move whole taka, so the books follow what really moved and money accounts match
            their statements. The difference is booked as rounding on the same entry. Each change saves at once.
          </CardDescription>
        </div>
      </CardHeader>
      <CardContent className="space-y-5">
        {!value ? (
          <p className="text-sm text-muted-foreground">Loading…</p>
        ) : (
          <>
            <fieldset disabled={!canEdit || saving} className="space-y-2">
              <legend className="mb-2 text-[13px] font-medium text-gray-900">Payments we make</legend>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {ROUNDING_MODES.map(m => (
                  <label key={m.value}
                    className={cn('flex cursor-pointer items-start gap-2.5 rounded-lg border px-3 py-2.5 text-sm transition-colors',
                      value.payments === m.value ? 'border-gray-900 bg-gray-50' : 'border-gray-200 hover:bg-gray-50',
                      (!canEdit || saving) && 'cursor-default opacity-70')}>
                    <input type="radio" name="rounding-payments" value={m.value} checked={value.payments === m.value}
                      onChange={() => save({ payments: m.value })} className="mt-0.5 size-4 border-gray-300 text-gray-900 focus:ring-gray-900" />
                    <span>
                      <span className="block font-medium text-gray-900">{m.label}</span>
                      <span className="block text-xs text-muted-foreground">{m.hint}</span>
                    </span>
                  </label>
                ))}
              </div>
              <p className="text-xs text-muted-foreground">
                The payer can still pay the exact amount for one payment (a card or bank debit that shows the poisha).
              </p>
            </fieldset>

            <fieldset disabled={!canEdit || saving}>
              <legend className="mb-2 text-[13px] font-medium text-gray-900">Payments we receive</legend>
              <label className={cn('flex cursor-pointer items-start gap-2.5 text-sm', (!canEdit || saving) && 'cursor-default opacity-70')}>
                <input type="checkbox" checked={value.receipts} onChange={e => save({ receipts: e.target.checked })}
                  className="mt-0.5 size-4 rounded border-gray-300 text-gray-900 focus:ring-gray-900" />
                <span>
                  <span className="block font-medium text-gray-900">Settle an invoice when the receipt is within one taka of the balance</span>
                  <span className="block text-xs text-muted-foreground">
                    A client paying ৳ 999 for ৳ 998.99, or ৳ 998 for ৳ 998.40, settles the invoice — the poisha over or short are booked as rounding.
                  </span>
                </span>
              </label>
            </fieldset>

            {!canEdit && (
              <p className="text-xs text-muted-foreground">Only people who can manage money accounts can change this.</p>
            )}
          </>
        )}
      </CardContent>
    </Card>
  )
}

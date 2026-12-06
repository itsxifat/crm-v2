/**
 * app/api/accounts/_lib/unitScope.js — business-unit filters shared by the
 * finance report routes (units report, P&L report, summary, transactions list,
 * dashboard stats).
 *
 * Every money row carries `unit`: 'VENTURE:<id>' | 'PRODUCT:<id>' | 'COMPANY',
 * or null (Unassigned: old rows the backfill could not place). Reports take an
 * optional `unit` query parameter (an exact unit value, or UNASSIGNED for null)
 * and are always limited to the viewer's finance scope (lib/finance/scope.js):
 * Super Admin / finance.units.all see every unit, anyone else only their own.
 *
 * Invoices are receivables, not ledger rows: an invoice's unit is its own
 * `unit` when set, else its project's venture, else COMPANY — the same rule the
 * settlement of that invoice is booked under.
 *
 * A row split between units (`unitSplits`, lib/units.js — an invoice whose
 * lines belong to several ventures, an expense divided between ventures) is in
 * every one of its units for its share: the filters match it through any of
 * them, and rowsInView / rowsByUnit / invoicesInView scale its amounts.
 */

import { Project } from '@/models'
import { COMPANY_UNIT, UNASSIGNED, parseUnit, ventureUnit, unitSharesOf, cleanSplits } from '@/lib/units'

/**
 * Read the `unit` query parameter.
 * @returns {{ unit?: string|null, error?: string }}
 *   unit undefined ⇒ no unit filter; null ⇒ Unassigned rows; a string ⇒ that unit.
 */
export function readUnitParam(searchParams, name = 'unit') {
  const raw = searchParams.get(name)?.trim()
  if (!raw) return { unit: undefined }
  if (raw === UNASSIGNED) return { unit: null }
  if (!parseUnit(raw)) return { error: 'Invalid unit' }
  return { unit: raw }
}

/**
 * `filter` limited to the viewer's scope and, when given, one unit (undefined ⇒
 * every unit in scope, null ⇒ Unassigned). The conditions are ANDed, so an
 * existing `$or` / `$and` in `filter` keeps working.
 */
export function unitFilter(filter, scope, unit, field = 'unit') {
  const conds = []
  // A split row matches through any of its units (`<field>Splits.unit`).
  const anyUnit = (cond) => ({ $or: [{ [field]: cond }, { [`${field}Splits.unit`]: cond }] })
  if (!scope?.all) conds.push(anyUnit({ $in: Array.isArray(scope?.units) ? scope.units : [] }))
  if (unit !== undefined) conds.push(unit === null ? { [field]: null } : anyUnit(unit))
  if (!conds.length) return filter
  return { ...filter, $and: [...(filter.$and ?? []), ...conds] }
}

/** True when a row of `unit` (null = Unassigned) is inside the viewer's scope. */
export function inScope(scope, unit) {
  if (!scope || scope.all) return true
  return unit != null && (scope.units ?? []).includes(unit)
}

/** True when a row (Transaction / Invoice) is in scope through any of its units. */
export function rowInScope(scope, row) {
  return unitSharesOf(row).some(s => inScope(scope, s.unit))
}

/** True when a row of `unit` is in scope and matches the `unit` parameter (see readUnitParam). */
export function unitVisible(scope, unit, param) {
  if (!inScope(scope, unit)) return false
  if (param === undefined) return true
  return param === null ? unit == null : unit === param
}

/** The unit value as the API returns it: null (Unassigned) becomes UNASSIGNED. */
export function unitKey(unit) {
  return unit == null || unit === '' ? UNASSIGNED : unit
}

/**
 * Unit of each invoice: its own `unit`, else the venture of its project
 * (projectId, or the first of a legacy projectIds list), else COMPANY.
 * @param {Array<{ _id, unit?, projectId?, projectIds? }>} invoices
 * @returns {Promise<Map<string, string>>} invoice id → unit
 */
export async function invoiceUnits(invoices) {
  const projectOf = (inv) => inv.projectId ?? inv.projectIds?.[0] ?? null
  const ids = [...new Set(invoices.filter(inv => !inv.unit).map(projectOf).filter(Boolean).map(String))]
  const projects = ids.length ? await Project.find({ _id: { $in: ids } }).select('venture').lean() : []
  const ventureOf = new Map(projects.map(p => [String(p._id), p.venture]))
  const out = new Map()
  for (const inv of invoices) {
    const pid = projectOf(inv)
    const unit = inv.unit || (pid ? ventureUnit(ventureOf.get(String(pid))) : null) || COMPANY_UNIT
    out.set(String(inv._id), unit)
  }
  return out
}

// ─────────────────────────────────────────────────────────────────────────────
// Split rows
// ─────────────────────────────────────────────────────────────────────────────

const LEDGER_AMOUNTS = ['amount', 'amountBDT', 'plAmountBDT', 'accountAmount']
const INVOICE_AMOUNTS = ['total', 'totalBDT', 'paidAmount']

/** Copy of `row` with the given amount fields multiplied by `share` (null stays null). */
function scaled(row, share, fields) {
  const out = { ...row }
  for (const f of fields) {
    const v = row[f]
    if (v === null || v === undefined || v === '') continue
    const n = Number(v)
    if (Number.isFinite(n)) out[f] = n * share
  }
  return out
}

/**
 * The part of each ledger row in view: in the viewer's scope and matching the
 * `unit` parameter (undefined ⇒ every unit in scope, null ⇒ Unassigned). A row
 * wholly in view is returned as is; a split row partly in view is a copy whose
 * amounts are scaled to the shares in view. Rows with nothing in view are left out.
 */
export function rowsInView(rows, scope, unit) {
  if (scope?.all && unit === undefined) return rows
  const out = []
  for (const row of rows) {
    const share = unitSharesOf(row)
      .filter(s => unitVisible(scope, s.unit, unit))
      .reduce((sum, s) => sum + s.share, 0)
    if (share <= 0) continue
    out.push(share >= 1 - 1e-9 ? row : scaled(row, share, LEDGER_AMOUNTS))
  }
  return out
}

/**
 * Ledger rows one unit at a time: a split row becomes one copy per unit, with
 * `unit` set to it and its amounts scaled to its share. Unsplit rows as they are.
 */
export function rowsByUnit(rows) {
  const out = []
  for (const row of rows) {
    const shares = unitSharesOf(row)
    if (shares.length < 2) { out.push(row); continue }
    for (const s of shares) out.push({ ...scaled(row, s.share, LEDGER_AMOUNTS), unit: s.unit, unitSplits: undefined })
  }
  return out
}

/**
 * Units and shares of each invoice: its own split (unitSplits), else its unit
 * by the invoiceUnits rule with share 1. Select `unitSplits` with the invoices.
 * @returns {Promise<Map<string, Array<{ unit: string, share: number }>>>} invoice id → shares
 */
export async function invoiceUnitShares(invoices) {
  const unsplit = invoices.filter(inv => !cleanSplits(inv.unitSplits))
  const units = unsplit.length ? await invoiceUnits(unsplit) : new Map()
  const out = new Map()
  for (const inv of invoices) {
    const split = cleanSplits(inv.unitSplits)
    out.set(String(inv._id), split ?? [{ unit: units.get(String(inv._id)), share: 1 }])
  }
  return out
}

/**
 * Invoices as seen from the view (scope + `unit` parameter, as rowsInView):
 * those with a unit in view, a split one scaled (total, totalBDT, paidAmount)
 * to its shares in view.
 */
export async function invoicesInView(invoices, scope, unit) {
  if (scope?.all && unit === undefined) return invoices
  const shares = await invoiceUnitShares(invoices)
  const out = []
  for (const inv of invoices) {
    const share = (shares.get(String(inv._id)) ?? [])
      .filter(s => unitVisible(scope, s.unit, unit))
      .reduce((sum, s) => sum + s.share, 0)
    if (share <= 0) continue
    out.push(share >= 1 - 1e-9 ? inv : scaled(inv, share, INVOICE_AMOUNTS))
  }
  return out
}

/**
 * lib/units.js — PURE helpers (client-safe) for the business unit a money record
 * belongs to. See docs/ventures-and-products.md.
 *
 * Every money record (Transaction, ProjectExpense, Invoice) carries `unit`:
 *   'VENTURE:<ventureId>'  a venture, e.g. VENTURE:ENTECH
 *   'PRODUCT:<productId>'  a product (its own business unit), e.g. PRODUCT:ENVO
 *   'COMPANY'              company-wide / shared cost or income
 *   null                   Unassigned — only old rows the backfill could not place
 *
 * `config` is the parsed crm_config object: { ventures: [{ id, label, prefix,
 * description, active }], products: [{ id, label, description, active }], … }.
 * A venture or product with active === false is hidden from pickers, but its
 * history still reports under it.
 */

export const COMPANY_UNIT = 'COMPANY'
// Query-parameter value meaning `unit: null` (rows not placed in any unit).
export const UNASSIGNED = 'UNASSIGNED'

export const UNIT_KIND_LABELS = { VENTURE: 'Ventures', PRODUCT: 'Products', COMPANY: 'Company' }

const COMPANY_LABEL    = 'Company / shared'
const UNASSIGNED_LABEL = 'Unassigned'

const idText = (id) => (id === null || id === undefined ? '' : String(id).trim())

/** 'VENTURE:ENTECH' for a venture id; null for an empty id. */
export function ventureUnit(id) {
  const s = idText(id)
  return s ? `VENTURE:${s}` : null
}

/** 'PRODUCT:ENVO' for a product id; null for an empty id. */
export function productUnit(id) {
  const s = idText(id)
  return s ? `PRODUCT:${s}` : null
}

/**
 * { kind: 'VENTURE' | 'PRODUCT' | 'COMPANY', id } for a stored unit value
 * (id null for COMPANY); null for null, UNASSIGNED or anything malformed.
 */
export function parseUnit(unit) {
  if (typeof unit !== 'string') return null
  const s = unit.trim()
  if (s === COMPANY_UNIT) return { kind: 'COMPANY', id: null }
  const m = /^(VENTURE|PRODUCT):(\S.*)$/.exec(s)
  if (!m) return null
  const id = m[2].trim()
  return id ? { kind: m[1], id } : null
}

const listOf = (config, key) => (Array.isArray(config?.[key]) ? config[key] : [])
const findById = (list, id) => list.find(x => x && String(x.id) === id) ?? null

/**
 * true for COMPANY, or for a venture / product whose id exists in `config`
 * (active or not). Use it to validate a unit a person submitted.
 */
export function isValidUnit(unit, config) {
  const p = parseUnit(unit)
  if (!p) return false
  if (p.kind === 'COMPANY') return true
  return !!findById(listOf(config, p.kind === 'VENTURE' ? 'ventures' : 'products'), p.id)
}

/**
 * Picker options: ventures, then products, then Company / shared.
 * [{ value, label, kind, active }]. Inactive ventures / products are left out
 * unless includeInactive (then their label ends in "(inactive)").
 */
export function unitOptions(config, { includeInactive = false } = {}) {
  const build = (list, kind, toUnit) => list
    .filter(x => x && idText(x.id) && (includeInactive || x.active !== false))
    .map(x => {
      const active = x.active !== false
      const label = String(x.label || x.id).trim()
      return { value: toUnit(x.id), label: active ? label : `${label} (inactive)`, kind, active }
    })
  return [
    ...build(listOf(config, 'ventures'), 'VENTURE', ventureUnit),
    ...build(listOf(config, 'products'), 'PRODUCT', productUnit),
    { value: COMPANY_UNIT, label: COMPANY_LABEL, kind: 'COMPANY', active: true },
  ]
}

/**
 * Display name: 'Enfinito Tech' · 'Envo (product)' · 'Company / shared' ·
 * 'Unassigned' (null / UNASSIGNED). A venture or product no longer in the
 * config shows its id; anything malformed shows as stored.
 */
export function unitLabel(unit, config) {
  if (unit === null || unit === undefined || unit === '' || unit === UNASSIGNED) return UNASSIGNED_LABEL
  const p = parseUnit(unit)
  if (!p) return String(unit)
  if (p.kind === 'COMPANY') return COMPANY_LABEL
  if (p.kind === 'VENTURE') return findById(listOf(config, 'ventures'), p.id)?.label || p.id
  return `${findById(listOf(config, 'products'), p.id)?.label || p.id} (product)`
}

// ─────────────────────────────────────────────────────────────────────────────
// Split records: one money record shared by several units
// ─────────────────────────────────────────────────────────────────────────────
//
// A project can belong to several ventures. Its invoice lines each name the
// venture that did the work, and an expense can be divided between ventures by
// amount. Such a record keeps `unit` = its lead unit (the largest share) and
// adds `unitSplits`:
//   Invoice, ProjectExpense  [{ unit, amount, share }]  amount in the record's currency
//   Transaction              [{ unit, share }]
// Shares are > 0 and add up to 1. A record of one unit has no unitSplits.

const SHARE_EPS = 1e-9
const round2 = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100

/**
 * Split from amounts per unit: [{ unit, amount }] → [{ unit, amount, share }],
 * the same unit merged, units without a positive amount dropped, largest first.
 * null when fewer than two units remain (the record is not split).
 */
export function splitFromAmounts(entries) {
  const byUnit = new Map()
  for (const e of Array.isArray(entries) ? entries : []) {
    const unit = typeof e?.unit === 'string' ? e.unit.trim() : ''
    const amount = Number(e?.amount)
    if (!unit || !Number.isFinite(amount) || amount <= 0) continue
    byUnit.set(unit, (byUnit.get(unit) ?? 0) + amount)
  }
  if (byUnit.size < 2) return null
  const total = [...byUnit.values()].reduce((s, a) => s + a, 0)
  return [...byUnit.entries()]
    .map(([unit, amount]) => ({ unit, amount: round2(amount), share: amount / total }))
    .sort((a, b) => b.share - a.share || a.unit.localeCompare(b.unit))
}

/**
 * A stored split, checked: [{ unit, share }] with at least two well-formed
 * units and shares adding up to 1 (re-normalised), else null.
 */
export function cleanSplits(splits) {
  if (!Array.isArray(splits) || splits.length < 2) return null
  const out = []
  for (const s of splits) {
    const share = Number(s?.share)
    if (!parseUnit(s?.unit) || !Number.isFinite(share) || share <= SHARE_EPS) return null
    out.push({ unit: String(s.unit).trim(), share })
  }
  if (new Set(out.map(s => s.unit)).size !== out.length) return null
  const total = out.reduce((sum, s) => sum + s.share, 0)
  if (Math.abs(total - 1) > 0.001) return null
  return out.map(s => ({ unit: s.unit, share: s.share / total }))
}

/** The lead unit of a split (largest share). */
export function leadUnitOf(splits) {
  const list = Array.isArray(splits) ? splits : []
  return list.reduce((best, s) => (!best || Number(s.share) > Number(best.share) ? s : best), null)?.unit ?? null
}

/**
 * Units and shares of a record: its unitSplits when it is split, else
 * [{ unit, share: 1 }] (unit null for an Unassigned record).
 */
export function unitSharesOf(row) {
  const split = cleanSplits(row?.unitSplits)
  if (split) return split
  const unit = typeof row?.unit === 'string' && row.unit.trim() ? row.unit.trim() : null
  return [{ unit, share: 1 }]
}

/** True when the record is divided between two or more units. */
export function isSplit(row) {
  return !!cleanSplits(row?.unitSplits)
}

/**
 * 'Enstudio 60% · Entech 40%' for a split record, else its unit's label. With
 * `money` (amount → text) a record that stores its split amounts (an expense,
 * an invoice) shows them instead: 'Enstudio ৳3,000.00 · Entech ৳2,000.00'.
 */
export function unitSharesLabel(row, config, { money = null } = {}) {
  const shares = unitSharesOf(row)
  if (shares.length < 2) return unitLabel(shares[0]?.unit ?? null, config)
  const amounts = money && Array.isArray(row?.unitSplits)
    ? new Map(row.unitSplits.filter(s => Number.isFinite(Number(s?.amount)) && s?.amount != null).map(s => [s.unit, Number(s.amount)]))
    : null
  return shares
    // Each part stays on one line ('Enmark ৳ 4,000.00' never breaks inside).
    .map(s => `${unitLabel(s.unit, config)} ${amounts?.has(s.unit) ? money(amounts.get(s.unit)) : formatShare(s.share)}`.replace(/ /g, '\u00a0'))
    .join(' · ')
}

/** 0.6 → '60%', 1/3 → '33.3%'. */
export function formatShare(share) {
  const pct = Math.round(Number(share) * 1000) / 10
  return `${Number.isInteger(pct) ? pct : pct.toFixed(1)}%`
}

// ─────────────────────────────────────────────────────────────────────────────
// Ventures of a project and of invoice lines
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Venture ids of a project, lead first: `ventures` when set, else the single
 * `venture` (projects saved before a project could have several).
 */
export function projectVentureIds(project) {
  const lead = idText(project?.venture)
  const list = (Array.isArray(project?.ventures) ? project.ventures : []).map(idText).filter(Boolean)
  const ids = lead ? [lead, ...list.filter(v => v !== lead)] : list
  return [...new Set(ids)]
}

/** Value of an invoice line before discount and VAT (quantity × rate). */
export function lineAmount(item) {
  const stored = Number(item?.amount)
  if (Number.isFinite(stored) && item?.amount !== null && item?.amount !== undefined && item?.amount !== '') return stored
  return (Number(item?.quantity) || 0) * (Number(item?.rate) || 0)
}

/**
 * What each venture charges on an invoice: [{ venture, label, amount }] in line
 * order of first appearance, amount = Σ quantity × rate of its lines (so the
 * amounts add up to the subtotal). Lines without a venture count under
 * `fallbackVenture` (the project's lead venture), or under '' when there is none.
 */
export function ventureTotals(items, { fallbackVenture = null, config = null } = {}) {
  const out = new Map()
  for (const item of Array.isArray(items) ? items : []) {
    const id = idText(item?.venture) || idText(fallbackVenture)
    const row = out.get(id) ?? { venture: id, label: '', amount: 0 }
    if (!row.label) row.label = idText(item?.ventureLabel) || ventureLabelOf(id, config)
    row.amount += lineAmount(item)
    out.set(id, row)
  }
  return [...out.values()].map(r => ({ ...r, amount: round2(r.amount) }))
}

/** Label of a venture id from the config ('' for no id; the id when unknown). */
export function ventureLabelOf(id, config) {
  const s = idText(id)
  if (!s) return ''
  return findById(listOf(config, 'ventures'), s)?.label || s
}

/**
 * Split of an invoice's income between ventures, from its lines: weighted by
 * each line's taxable value (after its share of the discount, before VAT/SD),
 * else its quantity × rate. null when every line is one venture.
 * @returns {Array<{ unit, amount, share }>|null}
 */
export function invoiceSplitFromItems(items, { fallbackVenture = null } = {}) {
  const weights = []
  for (const item of Array.isArray(items) ? items : []) {
    const unit = ventureUnit(idText(item?.venture) || idText(fallbackVenture))
    if (!unit) continue
    const taxable = Number(item?.taxableValue)
    const amount = Number.isFinite(taxable) && item?.taxableValue !== null && item?.taxableValue !== undefined
      ? taxable
      : lineAmount(item)
    weights.push({ unit, amount })
  }
  return splitFromAmounts(weights)
}

/**
 * Check a split a person entered: [{ unit, amount }] for a record of `total`.
 * Every unit must be valid (isValidUnit with `config`, and in `allowed` when
 * given), amounts positive, and together equal to the total (to the paisa).
 * @returns {{ splits: Array<{ unit, amount, share }>|null } | { error: string }}
 *   splits null when the entries name a single unit (no split).
 */
export function checkSplitInput(entries, { total, config, allowed = null } = {}) {
  if (entries === undefined || entries === null) return { splits: null }
  if (!Array.isArray(entries)) return { error: 'The split between ventures must be a list' }
  const rows = entries.filter(e => e && (String(e.unit ?? '').trim() || (e.amount !== '' && e.amount != null)))
  if (rows.length === 0) return { splits: null }
  for (const e of rows) {
    const unit = String(e.unit ?? '').trim()
    if (!unit) return { error: 'Choose a venture for every part of the split' }
    if (!isValidUnit(unit, config) || (allowed && !allowed.includes(unit))) {
      return { error: `${unitLabel(unit, config)} can't be part of this split` }
    }
    const amount = Number(e.amount)
    if (!Number.isFinite(amount) || amount <= 0) return { error: `Enter an amount above zero for ${unitLabel(unit, config)}` }
  }
  const sum = round2(rows.reduce((s, e) => s + Number(e.amount), 0))
  const want = round2(total)
  if (Math.abs(sum - want) > 0.005) {
    return { error: `The split adds up to ${sum.toLocaleString('en-BD', { minimumFractionDigits: 2 })}, not the total of ${want.toLocaleString('en-BD', { minimumFractionDigits: 2 })}` }
  }
  return { splits: splitFromAmounts(rows.map(e => ({ unit: String(e.unit).trim(), amount: Number(e.amount) }))) }
}

/**
 * The ventures chosen for a project: `venture` (the lead) and / or `ventures`
 * (every venture, any order). Each must be a venture in `config` (active or
 * not). → { venture, ventures } with the lead first, or { error }.
 * The lead is `venture` when it is in the list, else the first of `ventures`.
 */
export function checkProjectVentures({ venture, ventures } = {}, config) {
  const list = (Array.isArray(ventures) ? ventures : []).map(idText).filter(Boolean)
  const lead = idText(venture)
  const ids = [...new Set(lead && (list.length === 0 || list.includes(lead)) ? [lead, ...list] : list)]
  if (ids.length === 0) return { error: 'Choose at least one venture' }
  if (ids.length > 20) return { error: 'Too many ventures' }
  const known = listOf(config, 'ventures')
  const unknown = ids.find(id => !findById(known, id))
  if (unknown) return { error: `Unknown venture: ${unknown}` }
  return { venture: ids[0], ventures: ids }
}

/**
 * Lines of a project invoice with their ventures: a line keeps a venture of the
 * project it names, else gets the project's lead venture; `ventureLabel` is
 * kept as it is now for the printed invoice. A standalone invoice (no project)
 * has no line ventures.
 * → { items, unit, unitSplits }: unit = the lead unit of the split, or the one
 *   venture of every line (null for a standalone invoice or a project without a
 *   venture); unitSplits = [{ unit, amount, share }] or null for one venture.
 */
export function withLineVentures(items, project, config) {
  const list = Array.isArray(items) ? items : []
  const ids = project ? projectVentureIds(project) : []
  if (ids.length === 0) {
    return { items: list.map(({ venture, ventureLabel, ...rest }) => rest), unit: null, unitSplits: null }
  }
  const lead = ids[0]
  const out = list.map(item => {
    const own = idText(item?.venture)
    const venture = ids.includes(own) ? own : lead
    return { ...item, venture, ventureLabel: ventureLabelOf(venture, config) }
  })
  const unitSplits = invoiceSplitFromItems(out)
  const unit = unitSplits ? unitSplits[0].unit : ventureUnit(out[0]?.venture ?? lead)
  return { items: out, unit, unitSplits }
}

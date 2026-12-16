/**
 * scripts/backfill-payment-dates.js
 *
 * Puts every record that repeats a payment's date on the day the payment was made,
 * as recorded in the books (Transaction.date: the payment date someone entered).
 *
 * Until 2026-12 the CRM wrote a few of these copies with the moment a payment was
 * confirmed or clicked through instead of the payment's own date:
 *   • Invoice.paidAt              — a client payment request confirmed on 1 Dec for
 *                                   money received on 23 Nov marked the invoice "paid
 *                                   1 Dec" (shared invoice page, WhatsApp, product users);
 *   • FreelancerAssignment.approvedAt / SalaryPayout.approvedAt
 *                                 — the freelancer page's "Paid ·" date was the moment
 *                                   Pay was clicked, not the "Paid on" date chosen;
 * and an entry re-dated in Accounts → Transactions did not move its client
 * payment record (ProjectPayment.paymentDate) or expense (paidAt, before 2026-12-07).
 *
 * The ledger rows themselves are NOT moved: they already carry the dates people
 * entered. (Expense payments recorded before the payment form had a date field are
 * corrected one by one in Accounts → Transactions → "Change paid date".)
 *
 * What it sets — only where the CALENDAR DAY (Asia/Dhaka) differs:
 *   1. ProjectPayment.paymentDate (CONFIRMED)    ← its ledger row's date
 *   2. ProjectExpense.paidAt (PAID / AUTHORIZED) ← its payment ledger row's date
 *   3. Invoice.paidAt (PAID)                     ← the date of its latest settlement
 *      (INCOME rows against it, not reversals, not reversed). Invoices with an issued
 *      credit note, or without settlement rows, are listed and left.
 *   4. FreelancerAssignment.approvedAt (PAID)    ← its expense's paidAt
 *   5. SalaryPayout.approvedAt (PAID)            ← its ledger row's date
 *
 * Each change gets an audit entry (role SYSTEM). With --apply the old values are saved
 * first to  payment-dates-backup-<timestamp>.json  (working directory), and
 * `--restore=<that file>` puts them back (only where this script's value is still there).
 *
 * DRY RUN BY DEFAULT. Pass --apply to write:
 *     node scripts/backfill-payment-dates.js --apply
 * Safe to re-run: a record on its payment day is not touched again.
 */

import 'dotenv/config'
import fs from 'fs'
import mongoose from 'mongoose'

const APPLY   = process.argv.includes('--apply') || process.env.npm_config_apply === 'true'
const RESTORE = process.argv.find(a => a.startsWith('--restore='))?.slice('--restore='.length) ?? null

const SCRIPT   = 'scripts/backfill-payment-dates.js'
const DHAKA_MS = 6 * 60 * 60 * 1000
/** Asia/Dhaka calendar day 'YYYY-MM-DD' of a stored date (null when missing). */
const dayKey = (d) => {
  if (!d) return null
  const t = new Date(d).getTime()
  return Number.isNaN(t) ? null : new Date(t + DHAKA_MS).toISOString().slice(0, 10)
}
const iso = (d) => (d ? new Date(d).toISOString() : null)

const TARGETS = {
  projectpayments:       { field: 'paymentDate', entity: 'PROJECT_PAYMENT' },
  projectexpenses:       { field: 'paidAt',      entity: 'EXPENSE' },
  invoices:              { field: 'paidAt',      entity: 'INVOICE' },
  freelancerassignments: { field: 'approvedAt',  entity: 'FREELANCER_ASSIGNMENT' },
  salarypayouts:         { field: 'approvedAt',  entity: 'SALARY_PAYOUT' },
}

function auditEntry(entity, entityId, field, from, to, reason) {
  return {
    userId: null,
    userRole: 'SYSTEM',
    action: 'UPDATE',
    entity,
    entityId: String(entityId),
    changes: JSON.stringify({ [field]: { from: iso(from), to: iso(to) }, reason: `${reason} — ${SCRIPT}` }),
    ipAddress: null,
    userAgent: null,
    createdAt: new Date(),
  }
}

async function restore(db, file) {
  const saved = JSON.parse(fs.readFileSync(file, 'utf8'))
  const rows = Array.isArray(saved?.changes) ? saved.changes : []
  console.log(`${rows.length} change(s) in ${file}`)
  let n = 0
  for (const r of rows) {
    const t = TARGETS[r.collection]
    if (!t) { console.log(`  ! unknown collection ${r.collection}`); continue }
    if (!APPLY) { console.log(`  would put ${r.label} back on ${dayKey(r.from) ?? 'empty'}`); continue }
    const _id = new mongoose.Types.ObjectId(r.id)
    const res = await db.collection(r.collection).updateOne(
      { _id, [t.field]: r.to ? new Date(r.to) : null },
      { $set: { [t.field]: r.from ? new Date(r.from) : null } },
    )
    if (res.modifiedCount) {
      n++
      await db.collection('auditlogs').insertOne(auditEntry(t.entity, _id, t.field, r.to, r.from, 'Put back on its earlier date (restore)'))
    } else console.log(`  ! ${r.label} has changed since — left as it is`)
  }
  if (APPLY) console.log(`✓ restored ${n} value(s)`)
}

async function main() {
  const uri = process.env.MONGODB_URI
  if (!uri) throw new Error('MONGODB_URI is not set (check your .env)')
  await mongoose.connect(uri)
  const db = mongoose.connection.db
  console.log(`✓ connected to ${db.databaseName}`)
  console.log(APPLY ? '⚠  APPLY MODE — changes will be written\n' : 'ℹ  DRY RUN — pass --apply to write\n')

  if (RESTORE) { await restore(db, RESTORE); return }

  const C = (name) => db.collection(name)
  const changes = []   // { collection, id, label, from, to, reason }
  const left    = []   // [label, why]
  const plan = (collection, doc, label, from, to, reason) => {
    if (!to) return
    if (dayKey(from) === dayKey(to)) return
    changes.push({ collection, id: String(doc._id), label, from: iso(from), to: iso(to), reason })
  }

  // Ledger rows that are reversed, or are reversals, do not date a payment.
  const reversedIds = new Set((await C('transactions').find({ reversalOf: { $ne: null } }, { projection: { reversalOf: 1 } }).toArray())
    .map(t => String(t.reversalOf)))
  const txById = new Map((await C('transactions').find({}, { projection: { txnId: 1, type: 1, date: 1, reference: 1, invoiceId: 1, reversalOf: 1 } }).toArray())
    .map(t => [String(t._id), t]))
  const live = (t) => t && !t.reversalOf && !reversedIds.has(String(t._id))

  // 1. Client payments ← their ledger row
  for (const p of await C('projectpayments').find({ status: 'CONFIRMED', transactionId: { $ne: null } }).toArray()) {
    const t = txById.get(String(p.transactionId))
    if (!live(t)) continue
    plan('projectpayments', p, `payment ${t.txnId ?? p._id}`, p.paymentDate, t.date, 'Client payment dated on its ledger date')
  }

  // 2. Expenses ← their payment ledger row
  const expenses = await C('projectexpenses').find(
    { status: { $in: ['PAID', 'AUTHORIZED'] }, accountsTransactionId: { $ne: null } },
    { projection: { expenseId: 1, paidAt: 1, accountsTransactionId: 1 } },
  ).toArray()
  const paidAtOf = new Map()
  for (const e of expenses) {
    const t = txById.get(String(e.accountsTransactionId))
    paidAtOf.set(String(e._id), e.paidAt ?? null)
    if (!live(t) || t.reference !== String(e._id)) continue
    plan('projectexpenses', e, `expense ${e.expenseId ?? e._id}`, e.paidAt, t.date, 'Expense paid date put on its ledger date')
    paidAtOf.set(String(e._id), t.date)
  }

  // 3. Invoices ← their latest settlement
  const settledOn = new Map()
  for (const t of txById.values()) {
    if (t.type !== 'INCOME' || !t.invoiceId || !live(t) || !t.date) continue
    const k = String(t.invoiceId)
    if (!settledOn.has(k) || new Date(t.date) > settledOn.get(k)) settledOn.set(k, new Date(t.date))
  }
  const withNotes = new Set((await C('creditnotes').find({ status: 'ISSUED' }, { projection: { invoiceId: 1 } }).toArray())
    .map(n => String(n.invoiceId)))
  for (const inv of await C('invoices').find({ status: 'PAID' }, { projection: { invoiceNumber: 1, paidAt: 1 } }).toArray()) {
    const label = `invoice ${inv.invoiceNumber ?? inv._id}`
    const on = settledOn.get(String(inv._id))
    if (withNotes.has(String(inv._id))) { if (on && dayKey(on) !== dayKey(inv.paidAt)) left.push([label, 'has an issued credit note']); continue }
    if (!on) { left.push([label, `paid ${dayKey(inv.paidAt) ?? '—'}, but no settlement in the books`]); continue }
    plan('invoices', inv, label, inv.paidAt, on, 'Invoice paid date put on its last payment date (was the confirmation date)')
  }

  // 4. Freelancer jobs ← their expense's paid date
  for (const a of await C('freelancerassignments').find({ paymentStatus: 'PAID', expenseId: { $ne: null } }, { projection: { approvedAt: 1, expenseId: 1 } }).toArray()) {
    const paidAt = paidAtOf.get(String(a.expenseId))
    if (!paidAt) continue
    plan('freelancerassignments', a, `freelancer job ${a._id}`, a.approvedAt, paidAt, 'Freelancer payment dated on its paid date (was the click time)')
  }

  // 5. Salary payouts ← their ledger row
  for (const p of await C('salarypayouts').find({ status: 'PAID', transactionId: { $ne: null } }, { projection: { approvedAt: 1, transactionId: 1, period: 1 } }).toArray()) {
    const t = txById.get(String(p.transactionId))
    if (!live(t)) continue
    plan('salarypayouts', p, `salary payout ${p.period ?? p._id}`, p.approvedAt, t.date, 'Salary payout dated on its paid date (was the click time)')
  }

  const count = (c) => changes.filter(x => x.collection === c).length
  console.log(`To change: ${changes.length} — client payments ${count('projectpayments')}, expenses ${count('projectexpenses')}, invoices ${count('invoices')}, freelancer jobs ${count('freelancerassignments')}, salary payouts ${count('salarypayouts')}\n`)
  for (const c of changes) console.log(`  set   ${c.label.padEnd(40)} ${dayKey(c.from) ?? '—'} → ${dayKey(c.to)}`)
  if (left.length) {
    console.log('')
    for (const [label, why] of left) console.log(`  left  ${label.padEnd(40)} ${why}`)
  }

  if (!APPLY || changes.length === 0) return

  const file = `payment-dates-backup-${new Date().toISOString().replace(/[:.]/g, '-')}.json`
  fs.writeFileSync(file, JSON.stringify({ script: SCRIPT, database: db.databaseName, at: new Date().toISOString(), changes }, null, 2))
  console.log(`\n✓ old values saved to ${file}`)

  let n = 0
  for (const c of changes) {
    const t = TARGETS[c.collection]
    const _id = new mongoose.Types.ObjectId(c.id)
    // Only while the value is still what was read.
    const res = await C(c.collection).updateOne(
      { _id, [t.field]: c.from ? new Date(c.from) : null },
      { $set: { [t.field]: new Date(c.to) } },
    )
    if (!res.modifiedCount) { console.log(`  ! ${c.label} changed meanwhile — left as it is`); continue }
    n++
    await C('auditlogs').insertOne(auditEntry(t.entity, _id, t.field, c.from, c.to, c.reason))
  }
  console.log(`✓ set ${n} date(s)`)
}

main()
  .catch(err => { console.error(err); process.exitCode = 1 })
  .finally(() => mongoose.disconnect())

/**
 * scripts/backfill-expense-payment-dates.js
 *
 * Dates expense payments in the ledger on the day they were paid.
 *
 * Expense payments recorded before the payment-date fix (lib/expensePayment.js
 * payExpense, 2026-10) put their ledger row (Transaction) on the EXPENSE's own
 * date: a freelancer bill of 1 Oct paid on 30 Nov showed in the books, the
 * statements and the P&L on 1 Oct, not on the day the money left, as the bank has
 * it. This moves each such row to its expense's payment date (paidAt — the same
 * instant a payment recorded today gets).
 *
 * A row is moved only when all of these hold — anything else is listed and left:
 *   • the expense is PAID / AUTHORIZED, its accountsTransactionId row exists, is
 *     its payment (reference = the expense id), not a reversal, not reversed;
 *   • the row sits on the expense's own day and the payment was on another day
 *     (what the old rule wrote — a row on any other day was dated by someone);
 *   • nobody re-dated the row by hand afterwards (an UPDATE TRANSACTION audit
 *     entry with a date change: that date was a person's choice);
 *   • it carries no tax entries (their dates and return periods would move too)
 *     and is not cleared / reconciled against a bank statement;
 *   • neither day is inside a locked period (finance settings lockedUntil), a row
 *     without a money account does not land on/after go-live, and a row with an
 *     account does not land before that account's opening date.
 *
 * Each moved row gets an UPDATE TRANSACTION audit entry (role SYSTEM). With
 * --apply the old dates are saved first to
 *     expense-payment-dates-backup-<timestamp>.json   (working directory)
 * and `--restore=<that file>` puts them back.
 *
 * DRY RUN BY DEFAULT. Pass --apply to write:
 *     node scripts/backfill-expense-payment-dates.js --apply
 *
 * Safe to re-run: a moved row is on its payment day and is not touched again.
 */

import 'dotenv/config'
import fs from 'fs'
import mongoose from 'mongoose'

const APPLY   = process.argv.includes('--apply') || process.env.npm_config_apply === 'true'
const RESTORE = process.argv.find(a => a.startsWith('--restore='))?.slice('--restore='.length) ?? null

const SCRIPT  = 'scripts/backfill-expense-payment-dates.js'
const DHAKA_MS = 6 * 60 * 60 * 1000
/** Asia/Dhaka calendar day 'YYYY-MM-DD' of a stored date (null when missing). */
const dayKey = (d) => {
  if (!d) return null
  const t = new Date(d).getTime()
  return Number.isNaN(t) ? null : new Date(t + DHAKA_MS).toISOString().slice(0, 10)
}
const iso = (d) => (d ? new Date(d).toISOString() : null)

async function financeSettings(db) {
  const row = await db.collection('settings').findOne({ key: 'finance_settings' })
  if (!row?.value) return {}
  try { return typeof row.value === 'string' ? JSON.parse(row.value) : row.value } catch { return {} }
}

function auditEntry(transactionId, from, to, reason) {
  return {
    userId: null,
    userRole: 'SYSTEM',
    action: 'UPDATE',
    entity: 'TRANSACTION',
    entityId: String(transactionId),
    changes: JSON.stringify({ date: { from: iso(from), to: iso(to) }, reason: `${reason} — ${SCRIPT}` }),
    ipAddress: null,
    userAgent: null,
    createdAt: new Date(),
  }
}

async function restore(db, file) {
  const saved = JSON.parse(fs.readFileSync(file, 'utf8'))
  const rows = Array.isArray(saved?.rows) ? saved.rows : []
  console.log(`${rows.length} row(s) in ${file}`)
  let n = 0
  for (const r of rows) {
    const _id = new mongoose.Types.ObjectId(r.transactionId)
    if (!APPLY) { console.log(`  would put ${r.txnId ?? r.transactionId} back on ${dayKey(r.from)}`); continue }
    // Only rows still where this script put them.
    const res = await db.collection('transactions').updateOne(
      { _id, date: new Date(r.to) },
      { $set: { date: new Date(r.from), updatedAt: new Date() } },
    )
    if (res.modifiedCount) {
      n++
      await db.collection('auditlogs').insertOne(auditEntry(_id, r.to, r.from, 'Expense payment put back on its earlier date (restore)'))
    } else console.log(`  ! ${r.txnId ?? r.transactionId} has moved since — left as it is`)
  }
  if (APPLY) console.log(`✓ restored ${n} row(s)`)
}

async function main() {
  const uri = process.env.MONGODB_URI
  if (!uri) throw new Error('MONGODB_URI is not set (check your .env)')
  await mongoose.connect(uri)
  const db = mongoose.connection.db
  console.log(`✓ connected to ${db.databaseName}`)
  console.log(APPLY ? '⚠  APPLY MODE — changes will be written\n' : 'ℹ  DRY RUN — pass --apply to write\n')

  if (RESTORE) { await restore(db, RESTORE); return }

  const expenses     = db.collection('projectexpenses')
  const transactions = db.collection('transactions')
  const accounts     = db.collection('moneyaccounts')
  const audit        = db.collection('auditlogs')

  const settings    = await financeSettings(db)
  const lockedUntil = settings.lockedUntil || null
  const goLiveDate  = settings.goLiveDate || null

  const paid = await expenses.find(
    { status: { $in: ['PAID', 'AUTHORIZED'] }, paidAt: { $ne: null }, accountsTransactionId: { $ne: null } },
    { projection: { expenseId: 1, title: 1, date: 1, paidAt: 1, accountsTransactionId: 1, taxEntryIds: 1 } },
  ).toArray()

  const txById = new Map((await transactions.find(
    { _id: { $in: paid.map(e => e.accountsTransactionId) } },
    { projection: { txnId: 1, date: 1, reference: 1, reversalOf: 1, accountId: 1, taxEntryIds: 1, clearStatus: 1, reconciliationId: 1 } },
  ).toArray()).map(t => [String(t._id), t]))

  // Rows that were reversed, and rows a person re-dated (audit: UPDATE TRANSACTION with a date change).
  const txIds = [...txById.keys()]
  const reversed = new Set((await transactions.find(
    { reversalOf: { $in: [...txById.values()].map(t => t._id) } }, { projection: { reversalOf: 1 } },
  ).toArray()).map(t => String(t.reversalOf)))
  // (This script's own entries — a move, or a --restore — are not a person's choice.)
  const handDated = new Set()
  for (const a of await audit.find({ entity: 'TRANSACTION', action: 'UPDATE', entityId: { $in: txIds } }).toArray()) {
    try {
      const c = JSON.parse(a.changes ?? '{}')
      if (c?.date && !String(c.reason ?? '').includes(SCRIPT)) handDated.add(String(a.entityId))
    } catch { /* not JSON */ }
  }
  const openingOf = new Map((await accounts.find({}, { projection: { openingDate: 1 } }).toArray())
    .map(a => [String(a._id), a.openingDate ? dayKey(a.openingDate) : null]))

  const moves = []
  const skipped = []
  let onPayDay = 0
  for (const e of paid) {
    const tx = txById.get(String(e.accountsTransactionId))
    const label = `${e.expenseId ?? e._id} ${tx?.txnId ?? ''}`.trim()
    if (!tx) { skipped.push([label, 'its ledger row is missing']); continue }
    const txDay = dayKey(tx.date), payDay = dayKey(e.paidAt), ownDay = dayKey(e.date)
    if (txDay === payDay) { onPayDay++; continue }
    const why =
      tx.reference !== String(e._id)            ? 'the linked ledger row is not this expense\'s payment'
      : tx.reversalOf                           ? 'the linked row is a reversal'
      : reversed.has(String(tx._id))            ? 'the payment was reversed'
      : txDay !== ownDay                        ? `dated ${txDay}, neither the expense date (${ownDay}) nor the payment date — set by someone`
      : handDated.has(String(tx._id))           ? `re-dated by hand to ${txDay} after the payment was recorded on ${payDay}`
      : (tx.taxEntryIds?.length || e.taxEntryIds?.length) ? 'it carries tax entries'
      : (tx.reconciliationId || ['CLEARED', 'RECONCILED'].includes(tx.clearStatus)) ? 'it is cleared / reconciled with a bank statement'
      : lockedUntil && (txDay <= lockedUntil || payDay <= lockedUntil) ? `books are locked up to ${lockedUntil}`
      : !tx.accountId && goLiveDate && payDay >= goLiveDate ? `it has no money account and ${payDay} is on/after go-live (${goLiveDate})`
      : tx.accountId && openingOf.get(String(tx.accountId)) && payDay < openingOf.get(String(tx.accountId)) ? 'the payment date is before its account\'s opening date'
      : null
    if (why) { skipped.push([label, why]); continue }
    moves.push({ expense: e, tx, from: tx.date, to: e.paidAt, label, txDay, payDay })
  }

  console.log(`${paid.length} paid expense(s): ${onPayDay} already on their payment day, ${moves.length} to move, ${skipped.length} left\n`)
  for (const m of moves) console.log(`  move  ${m.label.padEnd(36)} ${m.txDay} → ${m.payDay}   ${m.expense.title ?? ''}`)
  if (skipped.length) {
    console.log('')
    for (const [label, why] of skipped) console.log(`  left  ${label.padEnd(36)} ${why}`)
  }

  if (!APPLY || moves.length === 0) return

  const file = `expense-payment-dates-backup-${new Date().toISOString().replace(/[:.]/g, '-')}.json`
  fs.writeFileSync(file, JSON.stringify({
    script: SCRIPT,
    database: db.databaseName,
    at: new Date().toISOString(),
    rows: moves.map(m => ({ transactionId: String(m.tx._id), txnId: m.tx.txnId ?? null, expenseId: String(m.expense._id), from: iso(m.from), to: iso(m.to) })),
  }, null, 2))
  console.log(`\n✓ old dates saved to ${file}`)

  let n = 0
  for (const m of moves) {
    // Only while the row is still where the old rule put it.
    const res = await transactions.updateOne({ _id: m.tx._id, date: m.from }, { $set: { date: new Date(m.to), updatedAt: new Date() } })
    if (!res.modifiedCount) { console.log(`  ! ${m.label} changed meanwhile — left as it is`); continue }
    n++
    await audit.insertOne(auditEntry(m.tx._id, m.from, m.to, 'Expense payment dated on its payment date (was on the expense date)'))
  }
  console.log(`✓ moved ${n} ledger row(s) to their payment date`)
}

main()
  .catch(err => { console.error(err); process.exitCode = 1 })
  .finally(() => mongoose.disconnect())

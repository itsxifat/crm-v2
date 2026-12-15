/**
 * scripts/separate-product-users.js
 *
 * Moves the accounts of our products (Envo accounts, NCOM workspaces) out of
 * Customers: their Client records become kind PRODUCT_USER, managed under
 * Products → <product> users (lib/products/catalog.js).
 *
 * Until now the products' billing sync (lib/products/sync.js) created every
 * account as a customer company. A record is moved only when all of these hold —
 * anything else is listed and left a customer:
 *   • the product created it (envoOwned / ncomOwned true) — a customer that was
 *     only linked to an account stays a customer;
 *   • nothing of the CRM's own sales is on it: no project, quotation, combined
 *     invoice or payment link, no invoice made in the CRM (only the product's
 *     bills) and no client payment other than the product's.
 * A record that has CRM business is a customer who also uses the product: it
 * stays in Customers and shows in the product's users with a "customer" badge.
 *
 * Each moved record gets an UPDATE CLIENT audit entry (role SYSTEM). With --apply
 * the moved ids are saved first to
 *     product-users-backup-<timestamp>.json   (working directory)
 * and `--restore=<that file>` makes them customers again.
 *
 * DRY RUN BY DEFAULT. Pass --apply to write:
 *     node scripts/separate-product-users.js --apply
 *
 * Safe to re-run: a moved record is not touched again.
 */

import 'dotenv/config'
import fs from 'fs'
import mongoose from 'mongoose'

const APPLY   = process.argv.includes('--apply') || process.env.npm_config_apply === 'true'
const RESTORE = process.argv.find(a => a.startsWith('--restore='))?.slice('--restore='.length) ?? null

const SCRIPT = 'scripts/separate-product-users.js'
// Same as lib/products/catalog.js PRODUCTS (kept here: scripts run without the app's path aliases).
const PRODUCTS = [
  { key: 'envo', label: 'Envo', idField: 'envoId', ownedField: 'envoOwned' },
  { key: 'ncom', label: 'NCOM', idField: 'ncomId', ownedField: 'ncomOwned' },
]
const PRODUCT_ID_FIELDS = PRODUCTS.map(p => p.idField)
const fromProduct = PRODUCT_ID_FIELDS.map(f => ({ [f]: { $ne: null } }))
const notFromProduct = Object.fromEntries(PRODUCT_ID_FIELDS.map(f => [f, null]))

function auditEntry(clientId, from, to, reason) {
  return {
    userId: null,
    userRole: 'SYSTEM',
    action: 'UPDATE',
    entity: 'CLIENT',
    entityId: String(clientId),
    changes: JSON.stringify({ kind: { from, to }, reason: `${reason} — ${SCRIPT}` }),
    ipAddress: null,
    userAgent: null,
    createdAt: new Date(),
  }
}

async function restore(db, file) {
  const data = JSON.parse(fs.readFileSync(file, 'utf8'))
  if (data.script !== SCRIPT) throw new Error(`${file} was not written by ${SCRIPT}`)
  console.log(`${data.rows.length} record(s) in ${file}`)
  if (!APPLY) { console.log('ℹ  pass --apply to make them customers again'); return }
  let n = 0
  for (const r of data.rows) {
    const _id = new mongoose.Types.ObjectId(r.clientId)
    const res = await db.collection('clients').updateOne({ _id, kind: 'PRODUCT_USER' }, { $set: { kind: 'CUSTOMER', updatedAt: new Date() } })
    if (!res.modifiedCount) { console.log(`  ! ${r.label} is not a product user now — left`); continue }
    n++
    await db.collection('auditlogs').insertOne(auditEntry(_id, 'PRODUCT_USER', 'CUSTOMER', 'Back to Customers (restore)'))
  }
  console.log(`✓ ${n} record(s) are customers again`)
}

async function main() {
  const uri = process.env.MONGODB_URI
  if (!uri) throw new Error('MONGODB_URI is not set (check your .env)')
  await mongoose.connect(uri)
  const db = mongoose.connection.db
  console.log(`✓ connected to ${db.databaseName}`)
  console.log(APPLY ? '⚠  APPLY MODE — changes will be written\n' : 'ℹ  DRY RUN — pass --apply to write\n')

  if (RESTORE) { await restore(db, RESTORE); return }

  const clients = db.collection('clients')
  const count = (name, filter) => db.collection(name).countDocuments(filter)

  const moves = []
  const kept = []
  for (const p of PRODUCTS) {
    const rows = await clients.find({ [p.idField]: { $ne: null } }).project({ company: 1, clientCode: 1, kind: 1, [p.idField]: 1, [p.ownedField]: 1 }).toArray()
    for (const c of rows) {
      const label = `${c.clientCode ?? c._id} ${p.label} #${c[p.idField]} ${JSON.stringify(c.company ?? '')}`
      if (c.kind === 'PRODUCT_USER') continue
      if (c[p.ownedField] !== true) { kept.push([label, `an existing customer linked to its ${p.label} account — stays a customer`]); continue }
      const [projects, quotations, combined, links, crmInvoices, crmPayments] = await Promise.all([
        count('projects', { clientId: c._id }),
        count('quotations', { clientId: c._id }),
        count('combinedinvoices', { clientId: c._id }),
        count('paymentlinks', { clientId: c._id }),
        count('invoices', { clientId: c._id, ...notFromProduct }),
        count('projectpayments', { clientId: c._id, ...notFromProduct }),
      ])
      const business = [
        projects && `${projects} project(s)`, quotations && `${quotations} quotation(s)`, combined && `${combined} combined invoice(s)`,
        links && `${links} payment link(s)`, crmInvoices && `${crmInvoices} CRM invoice(s)`, crmPayments && `${crmPayments} other payment(s)`,
      ].filter(Boolean)
      if (business.length) { kept.push([label, `stays a customer (it also uses ${p.label}): ${business.join(', ')}`]); continue }
      const bills = await count('invoices', { clientId: c._id, $or: fromProduct })
      moves.push({ client: c, product: p, label, bills })
    }
  }

  console.log(`${moves.length} to move to product users, ${kept.length} left as customers\n`)
  for (const m of moves) console.log(`  move  ${m.label.padEnd(48)} ${m.bills} ${m.product.label} bill(s)`)
  if (kept.length) {
    console.log('')
    for (const [label, why] of kept) console.log(`  left  ${label.padEnd(48)} ${why}`)
  }

  if (!APPLY || moves.length === 0) return

  const file = `product-users-backup-${new Date().toISOString().replace(/[:.]/g, '-')}.json`
  fs.writeFileSync(file, JSON.stringify({
    script: SCRIPT,
    database: db.databaseName,
    at: new Date().toISOString(),
    rows: moves.map(m => ({ clientId: String(m.client._id), label: m.label, product: m.product.key })),
  }, null, 2))
  console.log(`\n✓ moved ids saved to ${file}`)

  let n = 0
  for (const m of moves) {
    const res = await clients.updateOne(
      { _id: m.client._id, kind: { $ne: 'PRODUCT_USER' }, [m.product.ownedField]: true },
      { $set: { kind: 'PRODUCT_USER', updatedAt: new Date() } },
    )
    if (!res.modifiedCount) { console.log(`  ! ${m.label} changed meanwhile — left`); continue }
    n++
    await db.collection('auditlogs').insertOne(auditEntry(m.client._id, 'CUSTOMER', 'PRODUCT_USER', `${m.product.label} account moved from Customers to ${m.product.label} users`))
  }
  console.log(`✓ ${n} record(s) are product users now`)
}

main()
  .catch(err => { console.error(err); process.exitCode = 1 })
  .finally(() => mongoose.disconnect())

/**
 * lib/finance/paymentDates.js — SERVER-ONLY.
 *
 * A payment's date lives on its ledger row (Transaction.date), and a few records
 * repeat it for their own screens. When the ledger date of a payment is changed
 * (Accounts → Transactions → "Change paid / received date", or "Edit transaction"),
 * movePaymentRecords() moves those copies with it, so the statements, vouchers,
 * invoices and payee histories all show the same day:
 *
 *   expense payment  → ProjectExpense.paidAt (vouchers, payment lists), and the
 *                      "Paid ·" date of its FreelancerAssignment / SalaryPayout
 *   client receipt   → ProjectPayment.paymentDate (invoice & project payment lists,
 *                      printed invoices, the client portal)
 *   invoice receipt  → Invoice.paidAt of a fully paid invoice (the day of its latest
 *                      settlement — shared invoice page, WhatsApp, product users)
 *
 * The caller has already checked and written the ledger row itself.
 */

import { ProjectExpense, ProjectPayment, FreelancerAssignment, SalaryPayout } from '@/models'
import { syncInvoicePaidAt } from '@/lib/paymentLedger'
import { isValidObjectId } from '@/lib/objectId'

const iso = (d) => (d ? new Date(d).toISOString() : null)

/**
 * @param {object} tx    the ledger row as it was BEFORE the change (lean)
 * @param {Date}   date  its new date
 * @returns {Promise<object>} what moved, for the audit log ({} when nothing did):
 *          { expensePaidAt, freelancerPaidAt, payoutPaidAt, paymentDate, invoicePaidAt } as { from, to }
 */
export async function movePaymentRecords(tx, date) {
  const to = new Date(date)
  const moved = {}

  // Expense payment: payExpense sets reference = expense id and links the row back.
  if (tx.reference && isValidObjectId(tx.reference)) {
    const before = await ProjectExpense.findOneAndUpdate(
      { _id: tx.reference, accountsTransactionId: tx._id },
      { $set: { paidAt: to } },
    ).select('paidAt').lean()
    if (before) {
      moved.expensePaidAt = { from: iso(before.paidAt), to: iso(to) }
      const assignment = await FreelancerAssignment.findOneAndUpdate(
        { expenseId: tx.reference, paymentStatus: 'PAID' },
        { $set: { approvedAt: to } },
      ).select('approvedAt').lean()
      if (assignment) moved.freelancerPaidAt = { from: iso(assignment.approvedAt), to: iso(to) }
    }
  }
  const payout = await SalaryPayout.findOneAndUpdate(
    { transactionId: tx._id, status: 'PAID' },
    { $set: { approvedAt: to } },
  ).select('approvedAt').lean()
  if (payout) moved.payoutPaidAt = { from: iso(payout.approvedAt), to: iso(to) }

  // Client receipt: the payment record shown on the invoice / project / portal.
  if (tx.type === 'INCOME') {
    const payment = await ProjectPayment.findOneAndUpdate(
      { transactionId: tx._id },
      { $set: { paymentDate: to } },
    ).select('paymentDate').lean()
    if (payment) moved.paymentDate = { from: iso(payment.paymentDate), to: iso(to) }
    if (tx.invoiceId) {
      const inv = await syncInvoicePaidAt(tx.invoiceId)
      if (inv) moved.invoicePaidAt = { from: iso(inv.from), to: iso(inv.to) }
    }
  }
  return moved
}

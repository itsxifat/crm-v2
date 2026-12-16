export const dynamic = 'force-dynamic'
import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import connectDB from '@/lib/mongodb'
import { Transaction, ProjectExpense, ProjectPayment, Invoice } from '@/models'
import { requirePerm } from '@/lib/rbac'
import { isValidObjectId } from '@/lib/objectId'
import { assertBooksOpen, assertTaxOpen } from '@/lib/finance/settings'
import { financeScope } from '@/lib/finance/scope'
import { rowInScope } from '@/app/api/accounts/_lib/unitScope'

const fail = (error, status) => NextResponse.json({ error }, { status })

// GET /api/transactions/[id]/payment-record
// What a ledger row records and the dates on file for it, for Accounts →
// Transactions → "Change paid / received date" (the change itself is PUT
// /api/transactions/[id] { date, dateNote }, which moves the linked records too):
//   { date, type, expense?: { expenseId, title, date, createdAt, paidAt },
//     payment?: { paymentDate, createdAt, confirmedAt, paymentMethod },
//     invoice?: { invoiceNumber, issueDate, dueDate, paidAt, status },
//     canChange, reason }   (reason: why the date cannot be changed here, when it cannot)
export async function GET(request, { params }) {
  try {
    const session = await getServerSession(authOptions)
    const denied  = requirePerm(session, 'finance.transactions.view')
    if (denied) return denied
    if (!isValidObjectId(params.id)) return fail('Not found', 404)

    await connectDB()
    const tx = await Transaction.findById(params.id).lean()
    if (!tx) return fail('Not found', 404)
    if (!rowInScope(await financeScope(session), tx)) return fail('Not found', 404)

    const [expense, payment, invoice, reversed] = await Promise.all([
      tx.reference && isValidObjectId(tx.reference)
        ? ProjectExpense.findOne({ _id: tx.reference, accountsTransactionId: tx._id })
          .select('expenseId title date createdAt paidAt origin').lean()
        : null,
      ProjectPayment.findOne({ transactionId: tx._id })
        .select('paymentDate createdAt confirmedAt paymentMethod status').lean(),
      tx.invoiceId ? Invoice.findById(tx.invoiceId).select('invoiceNumber issueDate dueDate paidAt status').lean() : null,
      Transaction.exists({ reversalOf: tx._id }),
    ])

    // Same rules as PUT /api/transactions/[id] for a date change.
    const kind = tx.kind || 'OPERATING'
    const cleared = (tx.clearStatus && tx.clearStatus !== 'UNCLEARED') || !!tx.reconciliationId
    const carriesTax = !!tx.tax && ['vatBDT', 'sdBDT', 'vdsBDT', 'tdsBDT'].some(k => Number(tx.tax[k]) > 0)
    const reason =
      tx.transferId                        ? 'This is one leg of a transfer — change the transfer instead.'
      : tx.reversalOf                      ? 'This is a reversal entry; it keeps the date it was made.'
      : reversed                           ? 'This entry was reversed; record the payment again instead.'
      : kind !== 'OPERATING'               ? 'This entry was posted by another record (tax, asset or movement) and keeps its date.'
      : tx.assetId || tx.purchaseBillId    ? 'This entry belongs to an asset or a purchase bill and keeps its date.'
      : tx.taxEntryIds?.length             ? 'This entry carries tax entries (VDS / TDS); reverse and record it again to change its date.'
      : cleared                            ? 'This entry is cleared or reconciled with a bank statement; undo that first.'
      : (await assertBooksOpen(tx.date))
        ?? (carriesTax ? await assertTaxOpen(tx.date) : null)
    return NextResponse.json({
      data: {
        id:   String(tx._id),
        txnId: tx.txnId ?? null,
        type: tx.type,
        date: tx.date,
        expense: expense ? {
          id: String(expense._id), expenseId: expense.expenseId ?? null, title: expense.title ?? null,
          date: expense.date ?? null, createdAt: expense.createdAt ?? null, paidAt: expense.paidAt ?? null, origin: expense.origin ?? null,
        } : null,
        payment: payment ? {
          id: String(payment._id), paymentDate: payment.paymentDate ?? null, createdAt: payment.createdAt ?? null,
          confirmedAt: payment.confirmedAt ?? null, paymentMethod: payment.paymentMethod ?? null,
        } : null,
        invoice: invoice ? {
          id: String(invoice._id), invoiceNumber: invoice.invoiceNumber ?? null, issueDate: invoice.issueDate ?? null,
          dueDate: invoice.dueDate ?? null, paidAt: invoice.paidAt ?? null, status: invoice.status ?? null,
        } : null,
        canChange: !reason,
        reason: reason || null,
      },
    })
  } catch (err) {
    console.error('[GET /api/transactions/[id]/payment-record]', err)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}

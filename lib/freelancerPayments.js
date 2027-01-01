/**
 * lib/freelancerPayments.js — every payment of one freelancer or agency, with what it was for.
 *
 * Three sources, one list: the agreed amount of an engagement, a monthly salary payout, and an
 * expense paid to them directly. Each row says which project (code and name) it belongs to,
 * when it was asked for and paid, and the numbers to find it again in the accounts.
 */
import { FreelancerAssignment, ProjectExpense, SalaryPayout, Transaction } from '@/models'

const PROJECT = { path: 'projectId', select: 'name projectCode venture status' }
const SETTLED = ['PAID', 'AUTHORIZED', 'REVERSING']
const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0)
const sid = (v) => (v ? String(v._id ?? v) : null)

const projectOf = (p) => (p?._id ? {
  id: sid(p), code: p.projectCode ?? null, name: p.name, venture: p.venture ?? null, status: p.status ?? null,
} : null)

/** What the expense behind a payment adds: numbers, method, tax held back. */
function expenseFacts(e, { staff, ledger }) {
  if (!e) return {}
  const tds = num(e.tax?.tdsAmount), vds = num(e.tax?.vdsAmount)
  return {
    expenseNo:   e.expenseId ?? null,
    voucherNo:   e.expenseInvoiceNo ?? null,
    category:    [e.category, e.subcategory].filter(Boolean).join(' / ') || null,
    requestedAt: e.createdAt ?? null,
    paidAt:      e.paidAt ?? null,
    method:      e.paymentMethod ?? null,
    reference:   e.paymentTxnId ?? null,
    tax:         tds || vds ? { tds, vds, net: e.tax?.netPayable ?? null } : null,
    // The accounts side (who paid, from where, the ledger entry) is for staff only.
    ...(staff ? {
      expenseId:   sid(e),
      // An account can be noted on a request before it is paid; it is "paid from" only after.
      paidFrom:    SETTLED.includes(e.status) ? e.accountId?.name ?? null : null,
      paidBy:      e.paidBy?.name ?? null,
      requestedBy: e.submittedBy?.name ?? null,
      note:        e.paymentNote ?? null,
      ledgerId:    sid(e.accountsTransactionId),
      ledgerNo:    ledger.get(sid(e.accountsTransactionId)) ?? null,
    } : {}),
  }
}

/**
 * @param {string} freelancerId   a Freelancer (agencies included)
 * @param {object} opts
 * @param {boolean} opts.staff      add who paid, from which account and the ledger entry
 * @param {boolean} opts.seeSalary  show salary amounts (pii.financial.view, or the person's own)
 */
export async function freelancerPayments(freelancerId, { staff = false, seeSalary = true } = {}) {
  const expenseFields = (q) => q
    .populate('accountId', 'name').populate('paidBy', 'name').populate('submittedBy', 'name').populate(PROJECT).lean()

  const [assignments, payouts, expenses] = await Promise.all([
    FreelancerAssignment.find({ freelancerId, paymentAmount: { $gt: 0 }, paymentStatus: { $in: ['PAYMENT_REQUESTED', 'PAID'] } })
      .populate(PROJECT).lean(),
    SalaryPayout.find({ freelancerId }).populate('approvedBy', 'name').lean(),
    expenseFields(ProjectExpense.find({ $or: [{ freelancerId }, { agencyId: freelancerId }] })),
  ])
  // An engagement or payout can point at an expense that carries no payee of its own.
  const have = new Set(expenses.map(e => sid(e)))
  const missing = assignments.map(a => a.expenseId).filter(id => id && !have.has(String(id)))
  const loose = payouts.map(p => p._id)
  if (missing.length || loose.length) {
    const more = await expenseFields(ProjectExpense.find({ $or: [{ _id: { $in: missing } }, { salaryPayoutId: { $in: loose } }] }))
    for (const e of more) if (!have.has(sid(e))) { have.add(sid(e)); expenses.push(e) }
  }

  const byId = new Map(expenses.map(e => [sid(e), e]))
  const byPayout = new Map(expenses.filter(e => e.salaryPayoutId).map(e => [String(e.salaryPayoutId), e]))
  const ledgerIds = staff ? [...expenses.map(e => e.accountsTransactionId), ...payouts.map(p => p.transactionId)].filter(Boolean) : []
  const ledger = new Map((ledgerIds.length ? await Transaction.find({ _id: { $in: ledgerIds } }).select('txnId').lean() : [])
    .map(t => [sid(t), t.txnId ?? null]))
  const ctx = { staff, ledger }
  const used = new Set()
  const rows = []

  for (const a of assignments) {
    const e = byId.get(sid(a.expenseId)) ?? null
    if (e) used.add(sid(e))
    const facts = expenseFacts(e, ctx)
    const paid = a.paymentStatus === 'PAID'
    rows.push({
      id: `a-${a._id}`, kind: 'ENGAGEMENT', title: a.projectId?.name ?? e?.title ?? 'Project',
      amount: num(a.paymentAmount), currency: a.currency || 'BDT', amountBDT: a.amountBDT ?? null,
      status: paid ? 'PAID' : 'REQUESTED',
      project: projectOf(a.projectId) ?? projectOf(e?.projectId),
      work: { stage: a.status, assignedAt: a.createdAt, acceptedAt: a.acceptedAt ?? null, completedAt: a.completedAt ?? null, terms: a.paymentNotes ?? null },
      ...facts,
      paidAt: paid ? (facts.paidAt ?? a.approvedAt ?? a.updatedAt) : null,
      requestedAt: facts.requestedAt ?? a.completedAt ?? a.updatedAt,
    })
  }

  for (const p of payouts) {
    const e = byPayout.get(sid(p)) ?? null
    if (e) used.add(sid(e))
    const facts = expenseFacts(e, ctx)
    const paid = p.status === 'PAID'
    rows.push({
      id: `s-${p._id}`, kind: 'SALARY', title: `Salary ${p.period}`, period: p.period,
      amount: seeSalary ? num(p.amount) : null, currency: p.currency || 'BDT', amountBDT: seeSalary ? p.amountBDT ?? null : null,
      status: paid ? 'PAID' : p.status === 'CANCELLED' ? 'CANCELLED' : 'REQUESTED',
      project: null,
      ...facts,
      ...(seeSalary ? {} : { tax: null }),
      paidAt: paid ? (facts.paidAt ?? p.approvedAt ?? p.updatedAt) : null,
      requestedAt: facts.requestedAt ?? p.createdAt,
      ...(staff ? {
        paidBy: facts.paidBy ?? p.approvedBy?.name ?? null,
        ledgerId: facts.ledgerId ?? sid(p.transactionId), ledgerNo: facts.ledgerNo ?? ledger.get(sid(p.transactionId)) ?? null,
        note: facts.note ?? p.note ?? null,
      } : {}),
    })
  }

  // Paid to them directly from a project's or the company's expenses.
  for (const e of expenses) {
    if (used.has(sid(e)) || e.status === 'REJECTED') continue
    const paid = SETTLED.includes(e.status)
    rows.push({
      id: `e-${e._id}`, kind: 'EXPENSE', title: e.title,
      amount: num(e.amount), currency: e.currency || 'BDT', amountBDT: e.amountBDT ?? null,
      status: paid ? 'PAID' : 'REQUESTED',
      project: projectOf(e.projectId),
      ...expenseFacts(e, ctx),
      paidAt: paid ? (e.paidAt ?? e.date) : null,
    })
  }

  return rows
    .map(r => ({ ...r, date: r.paidAt ?? r.requestedAt ?? null }))
    .sort((a, b) => new Date(b.date ?? 0) - new Date(a.date ?? 0))
}

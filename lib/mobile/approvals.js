/**
 * lib/mobile/approvals.js — one queue of everything waiting for this person's decision.
 *
 * Each item says how to act on it: the app calls the module's own API route, so the rules
 * (permissions, no approving your own leave, already decided…) stay where they are.
 *   { key, label, tone: 'primary'|'danger', method, path, body, note?: field the app asks a
 *     reason for, form?: 'PAY_EXPENSE'|'CONFIRM_PAYMENT' (opens the app's form instead) }
 */
import { Leave, ProjectExpense, ProjectPayment, SalaryRevision, PasswordResetRequest, EditRequest, Task } from '@/models'
import { canDo } from '@/lib/rbac'
import { getOwnEmployeeId } from '@/lib/hrAccess'
import { projectMap } from '@/lib/tasks/share'

const CAP = 100
const LEAVE_LABEL = { ANNUAL: 'Annual', SICK: 'Sick', CASUAL: 'Casual', MATERNITY: 'Maternity', PATERNITY: 'Paternity', UNPAID: 'Unpaid', OTHER: 'Other' }
const DAY = 86_400_000

const person = (u) => (u ? { name: u.name ?? null, avatar: u.avatar ?? null } : null)
const act = (key, label, tone, method, path, body, extra) => ({ key, label, tone, method, path, body, ...extra })

const SOURCES = [
  {
    kind: 'LEAVE',
    can: (s) => canDo(s, 'hr.leaves.approve'),
    filter: async (s) => {
      const own = s.user.role === 'SUPER_ADMIN' ? null : await getOwnEmployeeId(s)
      return { status: 'PENDING', ...(own && { employeeId: { $ne: own } }) }
    },
    model: Leave,
    async items(filter) {
      const rows = await Leave.find(filter).sort({ createdAt: -1 }).limit(CAP)
        .populate({ path: 'employeeId', select: 'userId designation', populate: { path: 'userId', select: 'name avatar' } }).lean()
      return rows.map(r => {
        const days = Math.round((new Date(r.endDate) - new Date(r.startDate)) / DAY) + 1
        const path = `/api/leaves/${r._id}`
        return {
          id: String(r._id), title: `${LEAVE_LABEL[r.type] ?? r.type} leave, ${days} ${days === 1 ? 'day' : 'days'}`,
          detail: r.reason ?? null, who: person(r.employeeId?.userId), at: r.createdAt,
          from: r.startDate, to: r.endDate, link: '/admin/leaves',
          actions: [
            act('approve', 'Approve', 'primary', 'PATCH', path, { status: 'APPROVED' }),
            act('reject', 'Reject', 'danger', 'PATCH', path, { status: 'REJECTED' }),
          ],
        }
      })
    },
  },
  {
    kind: 'EXPENSE',
    can: (s) => canDo(s, 'finance.payments.confirm'),
    filter: () => ({ status: 'PENDING' }),
    model: ProjectExpense,
    async items(filter) {
      const rows = await ProjectExpense.find(filter).sort({ createdAt: -1 }).limit(CAP)
        .select('expenseId title amount currency category date notes origin projectId paidToName invoiceUrl submittedBy createdAt')
        .populate('submittedBy', 'name avatar').populate('projectId', 'name').lean()
      return rows.map(r => ({
        id: String(r._id), title: r.title, amount: r.amount, currency: r.currency ?? 'BDT',
        detail: [r.expenseId, r.category, r.projectId?.name ?? r.paidToName].filter(Boolean).join(' · '),
        who: person(r.submittedBy), at: r.createdAt, attachment: r.invoiceUrl ?? null,
        link: `/admin/accounts?tab=requests&expense=${r._id}`,
        actions: [
          act('pay', 'Record payment', 'primary', 'PATCH', `/api/expenses/${r._id}`, { action: 'pay' }, { form: 'PAY_EXPENSE' }),
          act('reject', 'Reject', 'danger', 'PATCH', `/api/expenses/${r._id}`, { action: 'reject' }, { note: 'note' }),
        ],
      }))
    },
  },
  {
    kind: 'CLIENT_PAYMENT',
    can: (s) => canDo(s, 'finance.payments.confirm'),
    filter: () => ({ status: 'PENDING_CONFIRMATION' }),
    model: ProjectPayment,
    async items(filter) {
      const rows = await ProjectPayment.find(filter).sort({ createdAt: -1 }).limit(CAP)
        .populate('projectId', 'name').populate('invoiceId', 'invoiceNumber').lean()
      return rows.map(r => ({
        id: String(r._id), title: r.invoiceId?.invoiceNumber ? `Payment for ${r.invoiceId.invoiceNumber}` : 'Client payment',
        amount: Number(r.amount) || 0, currency: r.currency ?? 'BDT', detail: r.projectId?.name ?? null, at: r.createdAt,
        paymentDate: r.paymentDate ?? null, accountId: r.accountId ? String(r.accountId) : null,
        link: '/admin/accounts?tab=confirmations',
        actions: [
          act('confirm', 'Confirm', 'primary', 'PATCH', `/api/project-payments/${r._id}`, { action: 'confirm' }, { form: 'CONFIRM_PAYMENT' }),
          act('reject', 'Reject', 'danger', 'PATCH', `/api/project-payments/${r._id}`, { action: 'reject' }, { note: 'rejectionNote' }),
        ],
      }))
    },
  },
  {
    kind: 'SALARY_REVISION',
    can: (s) => canDo(s, 'hr.salary.approve'),
    filter: () => ({ status: 'PENDING' }),
    model: SalaryRevision,
    async items(filter, session) {
      const money = canDo(session, 'pii.financial.view')
      const rows = await SalaryRevision.find(filter).sort({ createdAt: -1 }).limit(CAP)
        .populate({ path: 'employeeId', select: 'userId', populate: { path: 'userId', select: 'name avatar' } }).lean()
      return rows.map(r => ({
        id: String(r._id), title: `${r.type[0]}${r.type.slice(1).toLowerCase()} from ${r.effectiveMonth}`,
        detail: money ? `৳${r.previousSalary.toLocaleString('en-IN')} → ৳${r.newSalary.toLocaleString('en-IN')}` : (r.reason ?? null),
        who: person(r.employeeId?.userId), at: r.createdAt, link: '/admin/salary-increments',
        actions: ['approve', 'reject'].map(a => act(a, a === 'approve' ? 'Approve' : 'Reject', a === 'approve' ? 'primary' : 'danger',
          'POST', '/api/salary-revisions/decide', { action: a, ids: [String(r._id)] }, a === 'reject' ? { note: 'note' } : undefined)),
      }))
    },
  },
  {
    kind: 'PASSWORD_RESET',
    can: (s) => canDo(s, 'sales.customers.passwordReset'),
    filter: () => ({ status: 'PENDING' }),
    model: PasswordResetRequest,
    async items(filter) {
      const rows = await PasswordResetRequest.find(filter).sort({ createdAt: -1 }).limit(CAP).populate('userId', 'name avatar').lean()
      return rows.map(r => ({
        id: String(r._id), title: 'Password reset request', detail: null, who: person(r.userId), at: r.createdAt,
        link: '/admin/password-requests',
        actions: [
          act('approve', 'Approve', 'primary', 'PATCH', `/api/password-reset-requests/${r._id}`, { action: 'approve' }),
          act('reject', 'Reject', 'danger', 'PATCH', `/api/password-reset-requests/${r._id}`, { action: 'reject' }, { note: 'note' }),
        ],
      }))
    },
  },
  {
    kind: 'EDIT_REQUEST',
    can: (s) => s.user.role === 'SUPER_ADMIN',
    filter: () => ({ status: 'PENDING' }),
    model: EditRequest,
    async items(filter) {
      const rows = await EditRequest.find(filter).sort({ createdAt: -1 }).limit(CAP).populate('requesterId', 'name avatar').lean()
      return rows.map(r => ({
        id: String(r._id), title: 'Wants to edit an expense', detail: r.reason, who: person(r.requesterId), at: r.createdAt,
        link: '/admin/accounts?tab=requests',
        actions: [
          act('approve', 'Approve', 'primary', 'PATCH', `/api/edit-requests/${r._id}`, { action: 'APPROVE' }, { reveals: 'otp' }),
          act('reject', 'Reject', 'danger', 'PATCH', `/api/edit-requests/${r._id}`, { action: 'REJECT' }, { note: 'reviewNote' }),
        ],
      }))
    },
  },
  {
    kind: 'TASK',
    can: (s) => canDo(s, 'tasks.view'),
    filter: async (s) => {
      const own = await getOwnEmployeeId(s)
      return own ? { assignedEmployeeId: own, assignmentStatus: 'ASSIGNED', status: { $nin: ['COMPLETED', 'CANCELLED'] } } : null
    },
    model: Task,
    async items(filter, session) {
      const rows = await Task.find(filter).sort({ createdAt: -1 }).limit(CAP).select('title projectId share status createdAt dueDate').lean()
      const projects = await projectMap(session, rows)
      return rows.map(r => ({
        id: String(r._id), title: r.title, detail: projects.get(String(r._id))?.name ?? null, at: r.createdAt, due: r.dueDate ?? null,
        link: `/admin/tasks?task=${r._id}`,
        actions: [
          act('accept', 'Accept', 'primary', 'PATCH', `/api/tasks/${r._id}`, { action: 'accept' }),
          act('decline', 'Decline', 'danger', 'PATCH', `/api/tasks/${r._id}`, { action: 'decline' }),
        ],
      }))
    },
  },
]

const mine = (session) => SOURCES.filter(s => s.can(session))

/** How many decisions are waiting. */
export async function approvalCount(session) {
  const counts = await Promise.all(mine(session).map(async s => {
    const f = await s.filter(session)
    return f ? s.model.countDocuments(f) : 0
  }))
  return counts.reduce((a, b) => a + b, 0)
}

export async function approvalItems(session) {
  const lists = await Promise.all(mine(session).map(async s => {
    const f = await s.filter(session)
    return f ? (await s.items(f, session)).map(i => ({ kind: s.kind, ...i })) : []
  }))
  return lists.flat().sort((a, b) => new Date(b.at) - new Date(a.at))
}


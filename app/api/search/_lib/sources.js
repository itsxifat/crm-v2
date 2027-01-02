/**
 * Record sources of the universal search (GET /api/search, the ⌘K bar).
 *
 * Each source lists the records one person may open — the same permission and
 * row scoping as its own list (expenses: everyone their own, payment confirmers
 * all; transactions: the finance scope; projects: the team rule; leads and
 * tasks: what is assigned to an employee) — as entries:
 *   { type, id, title, subtitle, href, fields: [[text, weight], …], at }
 * `fields` are what the query is matched against (lib/fuzzy.scoreRecord);
 * contact details are among them only for people with pii.contact.view.
 * Records are read with a projection, newest first, at most CAP per source.
 */

import {
  ProjectExpense, Transaction, Invoice, CombinedInvoice, Quotation, Project, Client, Lead, Task,
  Employee, Freelancer, Vendor, PurchaseBill, Asset, MoneyAccount, User,
} from '@/models'
import { canDo, canDoAny, seesOnlyOwn } from '@/lib/rbac'
import { formatMoney } from '@/lib/currencies'
import { getConfig } from '@/lib/getConfig'
import { financeScope } from '@/lib/finance/scope'
import { rowInScope } from '@/app/api/accounts/_lib/unitScope'
import { getOwnEmployeeId } from '@/lib/leadAccess'
import { meOf, taskScope } from '@/lib/tasks/access'
import { projectMap } from '@/lib/tasks/share'
import { PRODUCT_LIST, PRODUCT_USER, customersOnly } from '@/lib/products/catalog'

const CAP = 3000

const str = (v) => (v === null || v === undefined ? '' : String(v))
const idStr = (v) => (v === null || v === undefined ? null : String(v?._id ?? v))
const num = (v) => {
  const n = Number(v?.$numberDecimal ?? v)
  return Number.isFinite(n) ? n : null
}
const day = (d) => (d ? new Date(d).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'Asia/Dhaka' }) : null)
const money = (v, cur = 'BDT') => (num(v) === null ? null : formatMoney(num(v), cur || 'BDT'))
/** 'IN_PROGRESS' → 'In progress'. */
const humanize = (s) => {
  const t = str(s).replace(/_/g, ' ').toLowerCase()
  return t ? t[0].toUpperCase() + t.slice(1) : ''
}
/** An amount as people type it: 4000, 4000.00, 4,000. */
const amountTexts = (v, w = 0.85) => {
  const n = num(v)
  if (n === null) return []
  return [[String(n), w], [n.toFixed(2), w], [n.toLocaleString('en-US'), w]]
}
const join = (...parts) => parts.filter(Boolean).join(' · ')

/**
 * Lookups shared by the sources of one search (people's names, clients,
 * projects…), each read once and only when a source needs it.
 */
export function searchContext(session) {
  const memo = new Map()
  const once = (key, load) => {
    if (!memo.has(key)) memo.set(key, load())
    return memo.get(key)
  }
  const byId = (rows) => new Map(rows.map(r => [String(r._id), r]))
  return {
    session,
    uid: session.user.id,
    pii: canDo(session, 'pii.contact.view'),
    users:       () => once('users', async () => byId(await User.find({}).select('name email phone').lean())),
    clients:     () => once('clients', async () => byId(await Client.find({}).select('company contactPerson clientCode userId').lean())),
    projects:    () => once('projects', async () => byId(await Project.find({}).select('name projectCode clientId').lean())),
    employees:   () => once('employees', async () => byId(await Employee.find({}).select('userId').lean())),
    freelancers: () => once('freelancers', async () => byId(await Freelancer.find({}).select('userId type agencyInfo.agencyName').lean())),
    vendors:     () => once('vendors', async () => byId(await Vendor.find({}).select('company').lean())),
    leads:       () => once('leads', async () => byId(await Lead.find({}).select('name company').lean())),
    accounts:    () => once('accounts', async () => byId(await MoneyAccount.find({}).select('name').lean())),
    config:      () => once('config', () => getConfig()),
  }
}

async function userName(ctx, id) {
  if (!id) return null
  return (await ctx.users()).get(idStr(id))?.name ?? null
}

async function clientName(ctx, id) {
  const c = id ? (await ctx.clients()).get(idStr(id)) : null
  if (!c) return { name: null, code: null }
  return { name: c.company || c.contactPerson || (await userName(ctx, c.userId)), code: c.clientCode ?? null }
}

async function projectOf(ctx, id) {
  const p = id ? (await ctx.projects()).get(idStr(id)) : null
  return p ? { name: p.name ?? null, code: p.projectCode ?? null } : { name: null, code: null }
}

/** Who an expense pays: freelancer / agency / vendor / employee / free text. */
async function payeeOf(ctx, e) {
  if (e.agencyId) {
    const f = (await ctx.freelancers()).get(idStr(e.agencyId))
    return f?.agencyInfo?.agencyName || (await userName(ctx, f?.userId))
  }
  if (e.freelancerId) {
    const f = (await ctx.freelancers()).get(idStr(e.freelancerId))
    return await userName(ctx, f?.userId)
  }
  if (e.vendorId) return (await ctx.vendors()).get(idStr(e.vendorId))?.company ?? null
  if (e.paidToEmployeeId) {
    const emp = (await ctx.employees()).get(idStr(e.paidToEmployeeId))
    return await userName(ctx, emp?.userId)
  }
  return e.paidToName ?? null
}

const contact = (ctx, ...values) => (ctx.pii ? values.filter(Boolean).map(v => [v, 0.9]) : [])

// ─── Sources ─────────────────────────────────────────────────────────────────

const expenses = {
  type: 'EXPENSE',
  // Everyone on staff sees their own; payment confirmers see every expense.
  can: () => true,
  async load(ctx) {
    const all = canDo(ctx.session, 'finance.payments.confirm')
    const inRequests = all || canDo(ctx.session, 'finance.payments.request')
    const rows = await ProjectExpense.find(all ? {} : { submittedBy: ctx.uid })
      .select('expenseId expenseInvoiceNo batchInvoiceNo title category subcategory notes amount currency status date paidAt projectId freelancerId agencyId vendorId paidToEmployeeId paidToName paymentTxnId origin createdAt')
      .sort({ createdAt: -1 }).limit(CAP).lean()
    return Promise.all(rows.map(async e => {
      const [payee, project] = await Promise.all([payeeOf(ctx, e), projectOf(ctx, e.projectId)])
      const id = String(e._id)
      return {
        type: 'EXPENSE', id,
        title: e.title,
        subtitle: join(e.expenseId, humanize(e.status), money(e.amount, e.currency),
          e.paidAt ? `paid ${day(e.paidAt)}` : day(e.date), payee, project.name),
        href: inRequests ? `/admin/accounts?tab=requests&expense=${id}` : `/admin/my-expenses?expense=${id}`,
        at: e.createdAt,
        fields: [
          [e.title, 1], [e.expenseId, 1], [e.expenseInvoiceNo, 1], [e.batchInvoiceNo, 0.9], [payee, 0.95],
          [[e.category, e.subcategory].filter(Boolean).join(' '), 0.7], [project.name, 0.7], [project.code, 0.8],
          [e.paymentTxnId, 0.85], [e.notes, 0.6], ...amountTexts(e.amount),
          [humanize(e.status), 0.5], [e.origin === 'REIMBURSEMENT' ? 'Reimbursement expense' : 'Expense payment', 0.5],
        ],
      }
    }))
  },
}

const transactions = {
  type: 'TRANSACTION',
  can: (s) => canDo(s, 'finance.transactions.view'),
  async load(ctx) {
    const scope = await financeScope(ctx.session)
    const rows = (await Transaction.find({})
      .select('txnId type kind category expenseCategory description reference paidToName vendor amount currency date projectId accountId unit unitSplits createdAt')
      .sort({ date: -1, createdAt: -1 }).limit(CAP).lean())
      .filter(t => rowInScope(scope, t))
    return Promise.all(rows.map(async t => {
      const [project, account] = await Promise.all([
        projectOf(ctx, t.projectId),
        t.accountId ? ctx.accounts().then(m => m.get(idStr(t.accountId))?.name ?? null) : null,
      ])
      const id = String(t._id)
      const party = t.paidToName || t.vendor || null
      return {
        type: 'TRANSACTION', id,
        title: t.description || t.category || t.txnId,
        subtitle: join(t.txnId, t.type === 'INCOME' ? 'Income' : 'Expense', money(t.amount, t.currency), day(t.date), party, account),
        href: `/admin/accounts?tab=transactions&tx=${id}`,
        at: t.date,
        fields: [
          [t.description, 1], [t.txnId, 1], [party, 0.95], [[t.category, t.expenseCategory].filter(Boolean).join(' '), 0.7],
          [t.reference, 0.8], [project.name, 0.7], [account, 0.6], ...amountTexts(t.amount),
          [t.type === 'INCOME' ? 'Income transaction' : 'Expense transaction', 0.5],
        ],
      }
    }))
  },
}

const invoices = {
  type: 'INVOICE',
  can: (s) => canDo(s, 'sales.invoices.view'),
  async load(ctx) {
    const rows = await Invoice.find({})
      .select('invoiceNumber clientId projectId items total currency status issueDate notes createdAt')
      .sort({ createdAt: -1 }).limit(CAP).lean()
    return Promise.all(rows.map(async i => {
      const [client, project] = await Promise.all([clientName(ctx, i.clientId), projectOf(ctx, i.projectId)])
      const items = Array.isArray(i.items) ? i.items.map(x => x?.description).filter(Boolean).join(' · ') : ''
      return {
        type: 'INVOICE', id: String(i._id),
        title: join(i.invoiceNumber, client.name) || 'Invoice',
        subtitle: join(humanize(i.status), money(i.total, i.currency), day(i.issueDate), project.name),
        href: `/admin/invoices/${i._id}`,
        at: i.createdAt,
        fields: [
          [i.invoiceNumber, 1], [client.name, 0.95], [client.code, 0.8], [project.name, 0.8], [project.code, 0.8],
          [items, 0.6], [i.notes, 0.5], ...amountTexts(i.total), [humanize(i.status), 0.5], ['Invoice', 0.5],
        ],
      }
    }))
  },
}

const combinedInvoices = {
  type: 'COMBINED_INVOICE',
  can: (s) => canDo(s, 'sales.invoices.view'),
  async load(ctx) {
    const rows = await CombinedInvoice.find({}).select('combinedNumber clientId projectId issuedAt notes createdAt')
      .sort({ createdAt: -1 }).limit(CAP).lean()
    return Promise.all(rows.map(async c => {
      const [client, project] = await Promise.all([clientName(ctx, c.clientId), projectOf(ctx, c.projectId)])
      return {
        type: 'COMBINED_INVOICE', id: String(c._id),
        title: join(c.combinedNumber, client.name) || 'Combined invoice',
        subtitle: join('Combined invoice', day(c.issuedAt ?? c.createdAt), project.name),
        href: `/admin/invoices/combined/${c._id}`,
        at: c.createdAt,
        fields: [[c.combinedNumber, 1], [client.name, 0.95], [project.name, 0.8], [c.notes, 0.5], ['Combined invoice', 0.5]],
      }
    }))
  },
}

const quotations = {
  type: 'QUOTATION',
  can: (s) => canDo(s, 'sales.quotations.view'),
  async load(ctx) {
    const rows = await Quotation.find({})
      .select('quotationNumber recipientName recipientCompany recipientEmail recipientPhone clientId leadId items total currency status issueDate createdAt')
      .sort({ createdAt: -1 }).limit(CAP).lean()
    return Promise.all(rows.map(async q => {
      const client = await clientName(ctx, q.clientId)
      const lead = q.leadId ? (await ctx.leads()).get(idStr(q.leadId)) : null
      const to = q.recipientCompany || q.recipientName || client.name || lead?.company || lead?.name || null
      const items = Array.isArray(q.items) ? q.items.map(x => x?.description).filter(Boolean).join(' · ') : ''
      return {
        type: 'QUOTATION', id: String(q._id),
        title: join(q.quotationNumber, to) || 'Quotation',
        subtitle: join(humanize(q.status), money(q.total, q.currency), day(q.issueDate)),
        href: `/admin/quotations/${q._id}`,
        at: q.createdAt,
        fields: [
          [q.quotationNumber, 1], [q.recipientCompany, 0.95], [q.recipientName, 0.95], [client.name, 0.9],
          [lead?.name, 0.9], [lead?.company, 0.9], [items, 0.6], ...amountTexts(q.total),
          ...contact(ctx, q.recipientEmail, q.recipientPhone), [humanize(q.status), 0.5], ['Quotation', 0.5],
        ],
      }
    }))
  },
}

const projects = {
  type: 'PROJECT',
  can: () => true,
  async load(ctx) {
    const { role } = ctx.session.user
    // Same rule as GET /api/projects: admins, managers with projects.view and employees
    // who also hold projects.assign see all; other staff the projects they manage or are
    // on the team of.
    const all = role === 'SUPER_ADMIN' || (role === 'MANAGER' && canDo(ctx.session, 'projects.view')) ||
      (role === 'EMPLOYEE' && !seesOnlyOwn(ctx.session, 'projects'))
    const filter = all ? {} : { $or: [{ projectManagerId: ctx.uid }, { teamMembers: ctx.uid }] }
    const [rows, cfg] = await Promise.all([
      Project.find(filter)
        .select('name projectCode clientId venture ventures category subcategory tags status description projectManagerId createdAt')
        .sort({ createdAt: -1 }).limit(CAP).lean(),
      ctx.config(),
    ])
    const ventureLabel = new Map((cfg?.ventures ?? []).map(v => [v.id, v.label]))
    return Promise.all(rows.map(async p => {
      const [client, pm] = await Promise.all([clientName(ctx, p.clientId), userName(ctx, p.projectManagerId)])
      const ventures = [...new Set([p.venture, ...(p.ventures ?? [])].filter(Boolean))].map(v => ventureLabel.get(v) ?? v).join(' ')
      return {
        type: 'PROJECT', id: String(p._id),
        title: p.name,
        subtitle: join(p.projectCode, humanize(p.status), client.name, ventures),
        href: `/admin/projects/${p._id}`,
        at: p.createdAt,
        fields: [
          [p.name, 1], [p.projectCode, 1], [client.name, 0.85], [client.code, 0.7], [pm, 0.6],
          [[p.category, p.subcategory].filter(Boolean).join(' '), 0.6], [Array.isArray(p.tags) ? p.tags.join(' ') : p.tags, 0.6],
          [ventures, 0.5], [p.description, 0.5], [humanize(p.status), 0.5], ['Project', 0.5],
        ],
      }
    }))
  },
}

const clients = {
  type: 'CLIENT',
  can: (s) => canDo(s, 'sales.customers.view'),
  async load(ctx) {
    // Customers only: Envo / NCOM accounts are their product's users (productUsers below).
    const rows = await Client.find(customersOnly())
      .select('company contactPerson clientCode userId companyEmail companyPhone city industry status createdAt')
      .sort({ createdAt: -1 }).limit(CAP).lean()
    const users = await ctx.users()
    return rows.map(c => {
      const owner = users.get(idStr(c.userId))
      const name = c.company || c.contactPerson || owner?.name || 'Customer'
      return {
        type: 'CLIENT', id: String(c._id),
        title: name,
        subtitle: join(c.clientCode, c.company ? (c.contactPerson || owner?.name) : null, c.city),
        href: `/admin/clients/${c._id}`,
        at: c.createdAt,
        fields: [
          [c.company, 1], [c.contactPerson, 1], [owner?.name, 1], [c.clientCode, 1], [c.industry, 0.5], [c.city, 0.5],
          ...contact(ctx, c.companyEmail, c.companyPhone, owner?.email, owner?.phone), ['Customer client', 0.5],
        ],
      }
    })
  },
}

// Users of our products (Envo accounts, NCOM workspaces) — managed under Products.
const productUsers = {
  type: 'PRODUCT_USER',
  can: (s) => canDo(s, 'sales.customers.view'),
  async load(ctx) {
    const rows = await Client.find({ kind: PRODUCT_USER })
      .select(`company contactPerson clientCode userId companyEmail companyPhone createdAt ${PRODUCT_LIST.map(p => p.idField).join(' ')}`)
      .sort({ createdAt: -1 }).limit(CAP).lean()
    const users = await ctx.users()
    return rows.flatMap(c => {
      const product = PRODUCT_LIST.find(p => c[p.idField] !== null && c[p.idField] !== undefined)
      if (!product) return []
      const owner = users.get(idStr(c.userId))
      const accountNo = c[product.idField]
      return [{
        type: 'PRODUCT_USER', id: String(c._id),
        title: c.company || c.contactPerson || owner?.name || `${product.label} ${product.customerNoun} ${accountNo}`,
        subtitle: join(`${product.label} user`, `${product.customerNoun} #${accountNo}`),
        href: `/admin/products/${product.key}/users/${c._id}`,
        at: c.createdAt,
        fields: [
          [c.company, 1], [c.contactPerson, 1], [owner?.name, 0.9], [String(accountNo), 0.9], [c.clientCode, 0.8],
          ...contact(ctx, c.companyEmail, c.companyPhone, owner?.email && !/\.invalid$/i.test(owner.email) ? owner.email : null, owner?.phone),
          [`${product.label} user`, 0.66], [`${product.label} users`, 0.66], ['product user', 0.6],
        ],
      }]
    })
  },
}

const leads = {
  type: 'LEAD',
  can: (s) => canDo(s, 'sales.leads.view'),
  async load(ctx) {
    // Employees see the leads assigned to them, or all with sales.leads.assign (GET /api/leads).
    let filter = {}
    if (seesOnlyOwn(ctx.session, 'leads')) {
      const own = await getOwnEmployeeId(ctx.session)
      if (!own) return []
      filter = { assignedToId: own }
    }
    const rows = await Lead.find(filter)
      .select('name company designation email phone service category status source createdAt')
      .sort({ createdAt: -1 }).limit(CAP).lean()
    return rows.map(l => ({
      type: 'LEAD', id: String(l._id),
      title: l.name || l.company || 'Lead',
      subtitle: join(l.company, humanize(l.status), l.service),
      href: `/admin/leads/${l._id}`,
      at: l.createdAt,
      fields: [
        [l.name, 1], [l.company, 0.95], [l.designation, 0.5], [l.service, 0.6], [l.category, 0.5], [l.source, 0.4],
        ...contact(ctx, l.email, l.phone), [humanize(l.status), 0.5], ['Lead', 0.5],
      ],
    }))
  },
}

const tasks = {
  type: 'TASK',
  can: (s) => canDo(s, 'tasks.view'),
  async load(ctx) {
    const rows = await Task.find(taskScope(await meOf(ctx.session))).select('title description projectId share status priority dueDate tags createdAt')
      .sort({ createdAt: -1 }).limit(CAP).lean()
    // A project kept from the person doing the task must not answer to its name here either.
    const projects = await projectMap(ctx.session, rows)
    return Promise.all(rows.map(async t => {
      const project = projects.get(String(t._id)) ?? { name: null }
      return {
        type: 'TASK', id: String(t._id),
        title: t.title,
        subtitle: join(humanize(t.status), project.name, t.dueDate ? `due ${day(t.dueDate)}` : null),
        href: `/admin/tasks/${t._id}`,
        at: t.createdAt,
        fields: [
          [t.title, 1], [project.name, 0.7], [Array.isArray(t.tags) ? t.tags.join(' ') : t.tags, 0.6],
          [t.description, 0.5], [humanize(t.status), 0.5], ['Task', 0.5],
        ],
      }
    }))
  },
}

const employees = {
  type: 'EMPLOYEE',
  can: (s) => canDo(s, 'hr.employees.view'),
  async load(ctx) {
    const rows = await Employee.find({}).select('userId employeeId designation position department phone createdAt')
      .sort({ createdAt: -1 }).limit(CAP).lean()
    const users = await ctx.users()
    return rows.map(e => {
      const u = users.get(idStr(e.userId))
      return {
        type: 'EMPLOYEE', id: String(e._id),
        title: u?.name ?? e.employeeId ?? 'Employee',
        subtitle: join(e.employeeId, e.designation || e.position, e.department),
        href: `/admin/employees/${e._id}`,
        at: e.createdAt,
        fields: [
          [u?.name, 1], [e.employeeId, 1], [e.designation, 0.6], [e.position, 0.6], [e.department, 0.5],
          ...contact(ctx, u?.email, u?.phone, e.phone), ['Employee staff', 0.5],
        ],
      }
    })
  },
}

const freelancers = {
  type: 'FREELANCER',
  can: (s) => canDoAny(s, ['hr.freelancers.manage', 'hr.agencies.manage']),
  async load(ctx) {
    const seeFreelancers = canDo(ctx.session, 'hr.freelancers.manage')
    const seeAgencies    = canDo(ctx.session, 'hr.agencies.manage')
    const types = [seeFreelancers && 'FREELANCER', seeAgencies && 'AGENCY'].filter(Boolean)
    const rows = await Freelancer.find({ type: { $in: types } })
      .select('userId type skills phone agencyInfo.agencyName createdAt')
      .sort({ createdAt: -1 }).limit(CAP).lean()
    const users = await ctx.users()
    return rows.map(f => {
      const u = users.get(idStr(f.userId))
      const agency = f.type === 'AGENCY'
      const name = (agency && f.agencyInfo?.agencyName) || u?.name || (agency ? 'Agency' : 'Freelancer')
      return {
        type: agency ? 'AGENCY' : 'FREELANCER', id: String(f._id),
        title: name,
        subtitle: join(agency ? 'Agency' : 'Freelancer', agency && f.agencyInfo?.agencyName ? u?.name : null, f.skills),
        href: agency ? `/admin/agencies/${f._id}` : `/admin/freelancers/${f._id}`,
        at: f.createdAt,
        fields: [
          [name, 1], [u?.name, 1], [f.skills, 0.5], ...contact(ctx, u?.email, u?.phone, f.phone),
          [agency ? 'Agency' : 'Freelancer', 0.5],
        ],
      }
    })
  },
}

const vendors = {
  type: 'VENDOR',
  can: (s) => canDo(s, 'hr.vendors.manage'),
  async load(ctx) {
    const rows = await Vendor.find({}).select('company contactName email phone serviceType createdAt')
      .sort({ createdAt: -1 }).limit(CAP).lean()
    return rows.map(v => ({
      type: 'VENDOR', id: String(v._id),
      title: v.company || v.contactName || 'Vendor',
      subtitle: join('Vendor', v.contactName, v.serviceType),
      href: `/admin/vendors?vendor=${v._id}`,
      at: v.createdAt,
      fields: [[v.company, 1], [v.contactName, 0.95], [v.serviceType, 0.5], ...contact(ctx, v.email, v.phone), ['Vendor supplier', 0.5]],
    }))
  },
}

const purchaseBills = {
  type: 'PURCHASE_BILL',
  can: (s) => canDoAny(s, ['inventory.view', 'inventory.purchase', 'inventory.manage']),
  async load() {
    const rows = await PurchaseBill.find({})
      .select('billNo vendorName supplierInvoiceNo mushakNo total currency status billDate notes lines.description createdAt')
      .sort({ createdAt: -1 }).limit(CAP).lean()
    return rows.map(b => ({
      type: 'PURCHASE_BILL', id: String(b._id),
      title: join(b.billNo, b.vendorName) || 'Purchase bill',
      subtitle: join(humanize(b.status), money(b.total, b.currency), day(b.billDate), b.supplierInvoiceNo ? `supplier no. ${b.supplierInvoiceNo}` : null),
      href: `/admin/inventory/purchases/${b._id}`,
      at: b.createdAt,
      fields: [
        [b.billNo, 1], [b.vendorName, 0.95], [b.supplierInvoiceNo, 0.9], [b.mushakNo, 0.8],
        [(b.lines ?? []).map(l => l?.description).filter(Boolean).join(' · '), 0.6], [b.notes, 0.5],
        ...amountTexts(b.total), ['Purchase bill', 0.5],
      ],
    }))
  },
}

const assets = {
  type: 'ASSET',
  can: (s) => canDoAny(s, ['inventory.view', 'inventory.manage']),
  async load() {
    const rows = await Asset.find({}).select('assetTag name brand model serialNumber status createdAt')
      .sort({ createdAt: -1 }).limit(CAP).lean()
    return rows.map(a => ({
      type: 'ASSET', id: String(a._id),
      title: a.name || a.assetTag || 'Asset',
      subtitle: join(a.assetTag, [a.brand, a.model].filter(Boolean).join(' '), humanize(a.status)),
      href: `/admin/inventory/assets/${a._id}`,
      at: a.createdAt,
      fields: [[a.name, 1], [a.assetTag, 1], [a.serialNumber, 0.9], [[a.brand, a.model].filter(Boolean).join(' '), 0.7], ['Asset', 0.5]],
    }))
  },
}

const moneyAccounts = {
  type: 'MONEY_ACCOUNT',
  can: (s) => canDoAny(s, ['finance.accounts.view', 'finance.accounts.manage', 'finance.accounts.reconcile']),
  async load() {
    const rows = await MoneyAccount.find({}).select('name code type bankName accountNumber mfsProvider status createdAt').lean()
    return rows.map(a => {
      const last4 = a.accountNumber ? String(a.accountNumber).slice(-4) : null
      return {
        type: 'MONEY_ACCOUNT', id: String(a._id),
        title: a.name,
        subtitle: join(humanize(a.type), a.bankName || humanize(a.mfsProvider), last4 ? `••${last4}` : null, a.status !== 'ACTIVE' ? humanize(a.status) : null),
        href: `/admin/finance/accounts/${a._id}`,
        at: a.createdAt,
        fields: [[a.name, 1], [a.code, 0.9], [a.bankName, 0.8], [a.mfsProvider, 0.6], [a.accountNumber, 0.9], ['Money account bank', 0.5]],
      }
    })
  },
}

export const SOURCES = [
  expenses, transactions, invoices, combinedInvoices, quotations, projects, clients, productUsers, leads, tasks,
  employees, freelancers, vendors, purchaseBills, assets, moneyAccounts,
]

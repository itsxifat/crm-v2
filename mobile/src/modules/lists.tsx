/** One entry per list: where it reads from, how it filters, and how a row looks. */
import { type ReactElement } from 'react';
import { Linking } from 'react-native';
import * as icons from 'lucide-react-native';
import type { Rec } from '@/lib/api';
import { date, money, onDay, relDay, sentence, count, ago, daysFromToday } from '@/lib/format';
import { labelOf } from '@/lib/status';
import { Avatar, type Option, type RowProps } from '@/ui';

export type ListDef = {
  title: string; path: string; perm?: string | string[]; search?: string | false; searchKey?: string; params?: Rec;
  filters?: { key: string; options: Option[] }[];
  rows?: (body: Rec) => Rec[]; row: (r: Rec) => RowProps & { to?: string | null };
  create?: { label: string; form?: string; web?: string; perm?: string };
  empty: { icon: icons.LucideIcon; title: string; text?: string }; head?: 'leads' | 'invoices' | 'accounts' | 'salary';
};
const opts = (...v: string[]): Option[] => v.map((x) => ({ value: x, label: labelOf(x) }));
export const TASK_STATUS = ['TODO', 'IN_PROGRESS', 'IN_REVIEW', 'COMPLETED', 'CANCELLED'];
export const LEAD_STATUS = ['NEW', 'CONTACTED', 'PROPOSAL_SENT', 'NEGOTIATION', 'WON', 'LOST'];
const idOf = (r: Rec) => String(r.id ?? r._id);
const personRow = (name: string, uri?: string | null): ReactElement => <Avatar name={name} uri={uri} />;
export const urgent = (p?: string) => (p === 'HIGH' || p === 'URGENT' ? p : null);
export const overdue = (d: any, status: string) => !!d && daysFromToday(d) < 0 && !['COMPLETED', 'CANCELLED', 'DELIVERED', 'APPROVED'].includes(status);
const talk = (s?: number) => (s ? (s < 60 ? `${s} s` : `${Math.round(s / 60)} min`) : 'Answered');
export const unitName = (u?: string | null) => (u ? sentence(u.split(':').pop()) : null);

export const LISTS: Record<string, ListDef> = {
  tasks: {
    title: 'Tasks', path: '/api/tasks', perm: 'tasks.view', search: 'Search tasks',
    filters: [{ key: 'status', options: opts(...TASK_STATUS) }],
    create: { label: 'New task', form: 'task', perm: 'tasks.create' },
    empty: { icon: icons.ClipboardList, title: 'No tasks', text: 'Tasks assigned to you show up here' },
    row: (t) => ({ title: t.title, sub: [t.projectId?.name, t.assignedEmployeeId?.userId?.name].filter(Boolean).join(', '), dot: urgent(t.priority), strike: t.status === 'COMPLETED', muted: t.status === 'COMPLETED', badge: t.status, meta: t.dueDate ? relDay(t.dueDate) : null, late: overdue(t.dueDate, t.status), to: `/task/${idOf(t)}` }),
  },
  projects: {
    title: 'Projects', path: '/api/projects', perm: 'projects.view', search: 'Search projects',
    filters: [{ key: 'status', options: opts('PENDING', 'IN_PROGRESS', 'ACTIVE', 'IN_REVIEW', 'REVISION', 'APPROVED', 'DELIVERED', 'ON_HOLD', 'CANCELLED') }],
    create: { label: 'New project', form: 'project', perm: 'projects.create' },
    empty: { icon: icons.Briefcase, title: 'No projects', text: 'Projects you are on show up here' },
    row: (p) => ({ title: p.name, sub: [p.projectCode, p.clientId?.company ?? p.clientId?.userId?.name].filter(Boolean).join(', '), badge: p.status, meta: p.deadline ? relDay(p.deadline) : p.projectType === 'MONTHLY' ? 'Monthly' : null, late: overdue(p.deadline, p.status), to: `/project/${idOf(p)}` }),
  },
  leads: {
    title: 'Leads', path: '/api/leads', perm: 'sales.leads.view', search: 'Search leads', head: 'leads',
    filters: [{ key: 'status', options: opts(...LEAD_STATUS) }],
    create: { label: 'New lead', form: 'lead', perm: 'sales.leads.create' },
    empty: { icon: icons.TrendingUp, title: 'No leads', text: 'Add one after your next call' },
    row: (l) => ({ lead: personRow(l.name), title: l.name, sub: l.company, badge: l.status, meta: l.value ? money(l.value) : null, to: `/lead/${idOf(l)}` }),
  },
  clients: {
    title: 'Customers', path: '/api/clients', perm: 'sales.customers.view', search: 'Search customers',
    create: { label: 'New customer', form: 'client', perm: 'sales.customers.create' },
    empty: { icon: icons.UserCheck, title: 'No customers' },
    row: (x) => ({ lead: <Avatar name={x.company || x.userId?.name} uri={x.logo} square />, title: x.company || x.userId?.name || x.clientCode, sub: x.company ? x.userId?.name : x.clientCode, meta: x.outstandingBalance ? money(x.outstandingBalance) : null, to: `/client/${idOf(x)}` }),
  },
  invoices: {
    title: 'Invoices', path: '/api/invoices', perm: 'sales.invoices.view', search: 'Number, customer or project', head: 'invoices',
    filters: [{ key: 'status', options: opts('DRAFT', 'SENT', 'PARTIALLY_PAID', 'PAID', 'OVERDUE', 'CANCELLED') }],
    create: { label: 'New invoice', web: '/admin/invoices/new', perm: 'sales.invoices.create' },
    empty: { icon: icons.FileText, title: 'No invoices' },
    row: (i) => ({ title: i.clientId?.company || i.clientId?.userId?.name || i.invoiceNumber, sub: [i.invoiceNumber, i.dueDate && `due ${onDay(i.dueDate)}`].filter(Boolean).join(', '), meta: money(i.total, i.currency), badge: i.status !== 'PAID' && i.due > 0 && i.dueDate && daysFromToday(i.dueDate) < 0 && i.status !== 'CANCELLED' && i.status !== 'DRAFT' ? 'OVERDUE' : i.status, to: `/invoice/${idOf(i)}` }),
  },
  quotations: {
    title: 'Quotations', path: '/api/quotations', perm: 'sales.quotations.view', search: 'Search quotations',
    filters: [{ key: 'status', options: opts('DRAFT', 'SENT', 'ACCEPTED', 'REJECTED', 'EXPIRED') }],
    create: { label: 'New quotation', web: '/admin/quotations/new', perm: 'sales.quotations.create' },
    empty: { icon: icons.FileSignature, title: 'No quotations' },
    row: (q) => ({ title: q.recipientCompany || q.recipientName || q.quotationNumber, sub: [q.quotationNumber, date(q.createdAt)].filter(Boolean).join(', '), meta: money(q.total, q.currency), badge: q.status, to: `/record/quotations/${idOf(q)}` }),
  },
  calls: {
    title: 'Call log', path: '/api/calls', search: 'Search calls', searchKey: 'q',
    rows: (b) => b.data?.calls ?? [],
    empty: { icon: icons.PhoneCall, title: 'No calls yet' },
    row: (x) => ({ title: x.contact?.name || x.number || 'Unknown number', sub: [sentence(x.direction), x.contact?.name && x.number, x.handledBy?.name].filter(Boolean).join(', '), meta: ago(x.startedAt), badge: x.answered ? 'ANSWERED' : 'MISSED', badgeLabel: x.answered ? talk(x.talkSec) : 'Missed', onPress: x.number && !x.internal ? () => { Linking.openURL(`tel:${x.number}`); } : undefined }),
  },
  accounts: {
    title: 'Money accounts', path: '/api/finance/accounts', search: false, head: 'accounts',
    create: { label: 'New account', web: '/admin/finance/accounts?new=1', perm: 'finance.accounts.manage' },
    empty: { icon: icons.Landmark, title: 'No money accounts', text: 'Add the bank, cash and mobile wallets you use' },
    row: (a) => ({ title: a.name, sub: [sentence(a.type), a.bankName, a.accountNumberMasked ?? a.accountNumber].filter(Boolean).join(', '), meta: money(a.balance ?? a.currentBalance, a.currency), to: `/web?to=${encodeURIComponent(`/admin/finance/accounts/${idOf(a)}`)}&title=${encodeURIComponent(a.name)}` }),
  },
  transactions: {
    title: 'Transactions', path: '/api/transactions', perm: 'finance.transactions.view', search: 'Search transactions',
    filters: [{ key: 'type', options: opts('INCOME', 'EXPENSE') }],
    create: { label: 'New transaction', web: '/admin/accounts?tab=transactions', perm: 'finance.transactions.create' },
    empty: { icon: icons.ArrowRightLeft, title: 'No transactions' },
    row: (t) => ({ title: t.description || t.title || sentence(t.category), sub: [sentence(t.category), date(t.date)].filter(Boolean).join(', '), meta: `${t.type === 'EXPENSE' ? '−' : '+'}${money(t.amount, t.currency)}`, dot: t.type }),
  },
  expenses: {
    title: 'Payment requests', path: '/api/expenses', perm: 'finance.payments.request', search: 'Search requests',
    filters: [{ key: 'status', options: opts('PENDING', 'PAID', 'AUTHORIZED', 'REJECTED') }],
    create: { label: 'New request', web: '/admin/accounts?tab=requests', perm: 'finance.payments.request' },
    empty: { icon: icons.Inbox, title: 'No payment requests' },
    row: (e) => ({ title: e.title, sub: [e.payee?.name ?? e.submittedBy?.name, e.expenseId].filter(Boolean).join(', '), meta: money(e.amount, e.currency), badge: e.status, to: `/record/expenses/${idOf(e)}` }),
  },
  'my-expenses': {
    title: 'My expenses', path: '/api/expenses', params: { mine: 'true', origin: 'REIMBURSEMENT' }, perm: 'finance.expenses.submit', search: false,
    filters: [{ key: 'status', options: opts('PENDING', 'PAID', 'REJECTED') }],
    create: { label: 'Claim an expense', form: 'expense', perm: 'finance.expenses.submit' },
    empty: { icon: icons.Receipt, title: 'No expenses', text: 'Photograph a receipt to claim it back' },
    row: (e) => ({ title: e.title, sub: [date(e.date), sentence(e.category)].filter(Boolean).join(', '), meta: money(e.amount, e.currency), badge: e.status, to: `/record/my-expenses/${idOf(e)}` }),
  },
  salary: {
    title: 'Salary', path: '/api/salary', perm: 'finance.salary.view', search: 'Search people', head: 'salary',
    filters: [{ key: 'status', options: opts('NOT_GENERATED', 'PENDING', 'PAID', 'AUTHORIZED') }],
    empty: { icon: icons.Banknote, title: 'No one here' },
    row: (s) => ({ lead: personRow(s.name, s.avatar), title: s.name, sub: s.designation ?? s.department, meta: money(s.slip?.netPay ?? s.baseSalary), badge: s.salaryStatus, to: `/web?to=${encodeURIComponent('/admin/salary')}&title=Salary` }),
  },
  employees: {
    title: 'Employees', path: '/api/employees', perm: 'hr.employees.view', search: 'Search people', params: { status: 'active' },
    create: { label: 'New employee', web: '/admin/employees', perm: 'hr.employees.create' },
    empty: { icon: icons.Users, title: 'No one here' },
    row: (e) => ({ lead: personRow(e.userId?.name, e.photo ?? e.userId?.avatar), title: e.userId?.name ?? e.employeeId, sub: [e.designation ?? e.position, e.department].filter(Boolean).join(', '), to: `/record/employees/${idOf(e)}` }),
  },
  leaves: {
    title: 'Leave', path: '/api/leaves', perm: 'hr.leaves.view', search: false,
    filters: [{ key: 'status', options: opts('PENDING', 'APPROVED', 'REJECTED') }],
    create: { label: 'Ask for leave', form: 'leave', perm: 'hr.leaves.view' },
    empty: { icon: icons.Clock, title: 'No leave requests' },
    row: (l) => { const n = Math.round((+new Date(l.endDate) - +new Date(l.startDate)) / 86_400_000) + 1; return { lead: personRow(l.employeeId?.userId?.name, l.employeeId?.userId?.avatar), title: l.employeeId?.userId?.name ?? 'Leave', sub: `${sentence(l.type)}, ${date(l.startDate)}${n > 1 ? ` to ${date(l.endDate)}` : ''}`, meta: count(n, 'day'), badge: l.status, to: null }; },
  },
  freelancers: {
    title: 'Freelancers', path: '/api/freelancers', perm: 'hr.freelancers.manage', search: 'Search freelancers',
    create: { label: 'Invite a freelancer', web: '/admin/freelancers' },
    empty: { icon: icons.UserCog, title: 'No freelancers' },
    row: (f) => ({ lead: personRow(f.agencyInfo?.agencyName ?? f.userId?.name, f.userId?.avatar), title: f.agencyInfo?.agencyName ?? f.userId?.name ?? 'Freelancer', sub: f.skills ?? sentence(f.type), badge: f.kyc?.status ?? f.profileStatus, to: `/record/freelancers/${idOf(f)}` }),
  },
  vendors: {
    title: 'Vendors', path: '/api/vendors', perm: 'hr.vendors.manage', search: 'Search vendors',
    create: { label: 'New vendor', form: 'vendor', perm: 'hr.vendors.manage' },
    empty: { icon: icons.Building2, title: 'No vendors' },
    row: (v) => ({ lead: <Avatar name={v.company} square />, title: v.company, sub: [v.serviceType, v.contactName].filter(Boolean).join(', '), to: `/record/vendors/${idOf(v)}` }),
  },
  assets: {
    title: 'Assets', path: '/api/inventory/assets', perm: ['inventory.view', 'inventory.manage'], search: 'Tag, name or serial number',
    filters: [{ key: 'status', options: opts('IN_STOCK', 'ASSIGNED', 'IN_REPAIR', 'DAMAGED', 'LOST', 'RETIRED') }],
    create: { label: 'New asset', web: '/admin/inventory/assets', perm: 'inventory.manage' },
    empty: { icon: icons.Laptop, title: 'No assets' },
    row: (a) => ({ title: a.name, sub: [a.assetTag, a.assignedEmployeeId?.userId?.name ?? a.locationId?.name].filter(Boolean).join(', '), badge: a.status, to: `/record/assets/${idOf(a)}` }),
  },
  'my-assets': {
    title: 'My equipment', path: '/api/my-assets', search: false, rows: (b) => b.data?.assets ?? [],
    empty: { icon: icons.PackageCheck, title: 'Nothing assigned to you', text: 'Equipment the company gives you shows up here' },
    row: (a) => ({ title: a.name ?? a.asset?.name, sub: [a.assetTag ?? a.tag ?? a.asset?.assetTag, a.serialNumber].filter(Boolean).join(', '), badge: a.acknowledgement?.status === 'PENDING' ? 'PENDING' : a.status, badgeLabel: a.acknowledgement?.status === 'PENDING' ? 'Confirm receipt' : undefined, to: '/web?to=%2Fadmin%2Fmy-assets&title=My%20equipment' }),
  },
  activity: {
    title: 'Activity log', path: '/api/activity-logs', perm: 'system.logs.view', search: false,
    empty: { icon: icons.Activity, title: 'No activity' },
    row: (a) => ({ lead: personRow(a.user?.name, a.user?.avatar), title: a.user?.name ?? 'System', sub: a.action === 'LOGIN' ? 'Signed in' : a.action === 'LOGOUT' ? 'Signed out' : `${sentence(a.action)} ${sentence(a.entity).toLowerCase()}`, meta: ago(a.createdAt) }),
  },
};

import {
  LayoutDashboard, Users, UserCheck, Briefcase, ClipboardList, FileText, TrendingUp, Settings2,
  CalendarDays, Clock, FileSignature, UserCog, Building2, ArrowRightLeft, CheckCircle2, Inbox,
  ShieldCheck, Activity, Bell, UserCircle, PieChart, Wallet, Landmark, Receipt, Percent, Banknote,
  KeyRound, LineChart, Scale, Calculator, FileSpreadsheet, BookOpen, FileCheck, FileMinus, ListChecks,
  Package, PackageCheck, Laptop, ShoppingCart, Boxes, ClipboardCheck, BarChart3, SlidersHorizontal,
  Mail, MessageCircle, CreditCard, ShieldAlert, Plus, AtSign, PenSquare, CalendarRange,
  PhoneCall, Smartphone, ClipboardPen, LifeBuoy,
} from 'lucide-react'
import { canDo } from '@/lib/rbac'

const STAFF = ['SUPER_ADMIN', 'MANAGER', 'EMPLOYEE']

// ─── Admin navigation ─────────────────────────────────────────────────────────
// A top-level entry is either a link ({ href }) or a collapsible group ({ items }).
// `permission` — RBAC permission string, or an array meaning ANY of them (keep it
// equal to the page's ROUTE_PERMISSIONS entry). SUPER_ADMIN always sees everything.
// `tab` + `basePath` — the link is a ?tab= view of basePath (active detection).
// `action` — opens a form instead of a page: shown with a plus, never the active entry.
export const NAV = [
  { href: '/admin', label: 'Dashboard', icon: LayoutDashboard, exact: true, permission: 'dashboard.view' },
  {
    // Everybody's work, with or without a project.
    label: 'Tasks',
    icon: ClipboardList,
    items: [
      { href: '/admin/tasks?new=1', label: 'Assign task', keywords: 'new give work employee workforce', icon: Plus, permission: 'tasks.assign', action: true },
      { href: '/admin/tasks', label: 'Task list', keywords: 'todo to-do work tasks', icon: ClipboardList, permission: 'tasks.view', exclude: ['/admin/tasks/performance'] },
      { href: '/admin/tasks/performance', label: 'Performance', keywords: 'employee score stars rating deadlines workforce', icon: TrendingUp, permission: 'tasks.performance', exclude: ['/admin/tasks/performance/me'] },
      // Managers find theirs under Performance.
      { href: '/admin/tasks/performance/me', label: 'My score', keywords: 'performance stars rating', icon: TrendingUp, permission: 'tasks.view', roles: ['EMPLOYEE'] },
    ],
  },
  // No permission: every staff member opens the mailbox; the API limits them to assigned accounts.
  { href: '/admin/mail', label: 'Mail', icon: Mail, exclude: ['/admin/mail/accounts'] },
  // No permission either: without support.view people see the tickets they work on.
  { href: '/admin/support', label: 'Support', keywords: 'tickets customer help issues complaints assign', icon: LifeBuoy },
  { href: '/admin/organizer', label: 'Organizer', icon: CalendarRange, permission: 'organizer.view' },
  {
    label: 'Sales',
    icon: TrendingUp,
    items: [
      { href: '/admin/leads',             label: 'Leads', keywords: 'pipeline prospects sales',           icon: TrendingUp,    permission: 'sales.leads.view' },
      { href: '/admin/clients',           label: 'Customers', keywords: 'clients companies',       icon: UserCheck,     permission: 'sales.customers.view' },
      { href: '/admin/quotations',        label: 'Quotations', keywords: 'quotes estimates proposals',      icon: FileSignature, permission: 'sales.quotations.view' },
      { href: '/admin/invoices',          label: 'Invoices', keywords: 'bills billing receivables',        icon: FileText,      permission: 'sales.invoices.view' },
      // Everyone with a phone sees their own calls; calls.view sees all of them.
      { href: '/admin/calls',             label: 'Call logs', keywords: 'phone calls',       icon: PhoneCall,     permission: 'calls.view', orPhone: true },
      { href: '/admin/password-requests', label: 'Password resets', icon: KeyRound,      permission: 'sales.customers.passwordReset' },
    ],
  },
  {
    // Our products' own users (Envo accounts, NCOM workspaces): not customers.
    label: 'Products',
    icon: Package,
    items: [
      { href: '/admin/products/envo/users', label: 'Envo users', keywords: 'envo accounts pbx subscribers product users', icon: PhoneCall, permission: 'sales.customers.view' },
      { href: '/admin/products/ncom/users', label: 'NCOM users', keywords: 'ncom workspaces stores websites product users', icon: Boxes, permission: 'sales.customers.view' },
    ],
  },
  {
    label: 'Projects',
    icon: Briefcase,
    items: [
      { href: '/admin/projects', label: 'Projects', keywords: 'jobs work', icon: Briefcase,     permission: 'projects.view' },
    ],
  },
  {
    label: 'Finance',
    icon: Wallet,
    items: [
      { href: '/admin/accounts',                   label: 'Overview', keywords: 'finance dashboard summary accounts',         icon: PieChart,       permission: 'finance.overview.view', exact: true },
      { href: '/admin/finance/accounts',           label: 'Money accounts', keywords: 'bank cash wallet bkash nagad balance statement',   icon: Landmark,       permission: ['finance.accounts.view', 'finance.accounts.manage', 'finance.accounts.reconcile'] },
      { href: '/admin/accounts?tab=transactions',  label: 'Transactions', keywords: 'ledger cash book entries statement income expense',     icon: ArrowRightLeft, permission: 'finance.transactions.view', basePath: '/admin/accounts', tab: 'transactions' },
      { href: '/admin/accounts?tab=confirmations', label: 'Confirmations', keywords: 'client payments received receipts',    icon: CheckCircle2,   permission: 'finance.payments.confirm',  basePath: '/admin/accounts', tab: 'confirmations' },
      { href: '/admin/accounts?tab=requests',      label: 'Payment requests', keywords: 'expenses bills pay vouchers combined invoice freelancer vendor payments', icon: Inbox,          permission: 'finance.payments.request',  basePath: '/admin/accounts', tab: 'requests' },
      { href: '/admin/my-expenses',                label: 'My expenses', keywords: 'reimbursement submit expense claims',      icon: Receipt,        permission: 'finance.expenses.submit' },
      { href: '/admin/salary',                     label: 'Salary', keywords: 'payroll salaries payslips',           icon: Banknote,       permission: 'finance.salary.view' },
      { href: '/admin/accounts?tab=pl',            label: 'Profit & loss', keywords: 'pnl p&l income statement report profit',    icon: LineChart,      permission: 'finance.reports.view',      basePath: '/admin/accounts', tab: 'pl' },
      { href: '/admin/accounts?tab=units',         label: 'Ventures & products', keywords: 'units report ventures products', icon: PieChart,  permission: 'finance.reports.view',      basePath: '/admin/accounts', tab: 'units' },
      { href: '/admin/finance/opening-balances',   label: 'Opening balances', keywords: 'go live setup', icon: Scale,          permission: ['finance.opening.manage', 'finance.periods.lock'] },
    ],
  },
  {
    label: 'Tax & VAT',
    icon: Calculator,
    items: [
      { href: '/admin/tax',              label: 'Overview',       icon: Calculator,      permission: ['tax.view', 'tax.manage'], exact: true },
      { href: '/admin/tax/vat-return',   label: 'VAT return', keywords: 'mushak 9.1 tax',     icon: FileSpreadsheet, permission: ['tax.view', 'tax.manage'] },
      { href: '/admin/tax/registers',    label: 'Registers',      icon: BookOpen,        permission: ['tax.view', 'tax.manage'] },
      { href: '/admin/tax/withholding',  label: 'Withholding', keywords: 'tds vds ait',    icon: Percent,         permission: ['tax.view', 'tax.manage'] },
      { href: '/admin/tax/certificates', label: 'Certificates',   icon: FileCheck,       permission: ['tax.view', 'tax.manage'] },
      { href: '/admin/tax/notes',        label: 'Credit & debit notes', icon: FileMinus, permission: ['tax.view', 'tax.manage', 'tax.notes.manage'] },
      { href: '/admin/tax/entries',      label: 'Tax ledger',     icon: ListChecks,      permission: ['tax.view', 'tax.manage'] },
      { href: '/admin/tax/settings',     label: 'Settings',       icon: Settings2,       permission: 'tax.manage' },
    ],
  },
  {
    label: 'Inventory',
    icon: Package,
    items: [
      { href: '/admin/inventory',           label: 'Overview',    icon: Package,           permission: ['inventory.view', 'inventory.manage'], exact: true },
      { href: '/admin/inventory/assets',    label: 'Assets',      icon: Laptop,            permission: ['inventory.view', 'inventory.manage'] },
      { href: '/admin/inventory/purchases', label: 'Purchases', keywords: 'purchase bills buying',   icon: ShoppingCart,      permission: ['inventory.view', 'inventory.purchase'] },
      { href: '/admin/inventory/stock',     label: 'Consumables', keywords: 'stock supplies', icon: Boxes,             permission: ['inventory.view', 'inventory.manage'] },
      { href: '/admin/inventory/audits',    label: 'Audits',      icon: ClipboardCheck,    permission: ['inventory.audit', 'inventory.manage'] },
      { href: '/admin/inventory/reports',   label: 'Reports',     icon: BarChart3,         permission: ['inventory.view', 'inventory.manage'] },
      { href: '/admin/inventory/settings',  label: 'Settings',    icon: SlidersHorizontal, permission: 'inventory.manage' },
    ],
  },
  {
    label: 'People',
    icon: Users,
    items: [
      { href: '/admin/employees',   label: 'Employees', keywords: 'staff people team hr',   icon: Users,        permission: 'hr.employees.view' },
      { href: '/admin/freelancers', label: 'Freelancers', keywords: 'contractors', icon: UserCog,      permission: 'hr.freelancers.manage' },
      { href: '/admin/vendors',     label: 'Vendors', keywords: 'suppliers',     icon: Building2,    permission: 'hr.vendors.manage' },
      { href: '/admin/agencies',    label: 'Agencies',    icon: Landmark,     permission: 'hr.agencies.manage' },
      { href: '/admin/details',     label: 'Missing details', keywords: 'payout bank bkash info incomplete profile request update whatsapp link', icon: ClipboardPen, permission: ['hr.employees.update', 'hr.freelancers.manage', 'hr.agencies.manage'] },
      { href: '/admin/attendance',  label: 'Attendance', keywords: 'check in presence',  icon: CalendarDays, permission: 'hr.attendance.view' },
      { href: '/admin/leaves',      label: 'Leaves', keywords: 'holiday vacation time off',      icon: Clock,        permission: 'hr.leaves.view' },
      { href: '/admin/salary-increments', label: 'Salary increments', icon: TrendingUp, permission: ['hr.salary.revise', 'hr.salary.approve'] },
      { href: '/admin/roles',       label: 'Roles',       icon: ShieldCheck,  permission: 'hr.roles.manage' },
    ],
  },
  {
    label: 'System',
    icon: Settings2,
    items: [
      { href: '/admin/config',        label: 'Configuration', keywords: 'settings setup', icon: Settings2, permission: 'system.config.view' },
      { href: '/admin/activity-logs', label: 'Activity logs', icon: Activity,  permission: 'system.logs.view' },
      { href: '/admin/mail/accounts', label: 'Mail accounts', icon: AtSign,    permission: 'mail.manage' },
      { href: '/admin/push',          label: 'Push notifications', keywords: 'mobile app phone announcement send', icon: Smartphone, permission: 'system.push.send' },
    ],
  },
]

// Personal pages — shown in the user menu, not the main nav.
export const ACCOUNT_NAV = [
  // No permission: everyone can complete their own profile/KYC and see their equipment.
  { href: '/admin/profile',       label: 'My profile',    icon: UserCircle },
  { href: '/admin/my-assets',     label: 'My assets',     icon: PackageCheck },
  { href: '/admin/account',       label: 'Account',       icon: UserCog, permission: 'account.profile.view' },
  { href: '/admin/notifications', label: 'Notifications', icon: Bell,    permission: 'account.notifications.view' },
]

// Extra entries that only appear in the command menu.
export const COMMAND_EXTRAS = [
  { group: 'Create', href: '/admin/invoices/new',            label: 'New invoice',       icon: Plus, permission: 'sales.invoices.create' },
  { group: 'Create', href: '/admin/quotations/new',          label: 'New quotation',     icon: Plus, permission: 'sales.quotations.create' },
  { group: 'Create', href: '/admin/projects/new',            label: 'New project',       icon: Plus, permission: 'projects.create' },
  { group: 'Create', href: '/admin/tasks?new=1',             label: 'New task',          icon: Plus, permission: 'tasks.create', roles: ['EMPLOYEE'] },
  { group: 'Create', href: '/admin/inventory/purchases/new', label: 'New purchase bill', icon: Plus, permission: 'inventory.purchase' },
  { group: 'Create', href: '/admin/mail?compose=1',          label: 'New email',         icon: PenSquare },
  { group: 'Create', href: '/admin/organizer?new=1',         label: 'New organizer',     icon: Plus, permission: 'organizer.manage' },
  { group: 'Configuration', href: '/admin/config?tab=company',      label: 'Company info',                 icon: Building2,     permission: 'system.config.view' },
  { group: 'Configuration', href: '/admin/config?tab=departments',  label: 'Departments',                  icon: Building2,     permission: 'system.config.view' },
  { group: 'Configuration', href: '/admin/config?tab=ventures',     label: 'Ventures & services',          icon: Settings2,     permission: 'system.config.view' },
  { group: 'Configuration', href: '/admin/config?tab=products',     label: 'Products',                     icon: Package,       permission: 'system.config.view' },
  { group: 'Configuration', href: '/admin/config?tab=leads',        label: 'Lead options',                 icon: ClipboardList, permission: 'system.config.view' },
  { group: 'Configuration', href: '/admin/config?tab=payment',      label: 'Categories & payments',        icon: CreditCard,    permission: 'system.config.view' },
  { group: 'Configuration', href: '/admin/config?tab=verification', label: 'Verification',                 icon: ShieldAlert,   permission: 'system.config.view' },
  { group: 'Configuration', href: '/admin/config?tab=email',        label: 'Email accounts',               icon: Mail,          roles: ['SUPER_ADMIN'] },
  { group: 'Configuration', href: '/admin/config?tab=whatsapp',     label: 'WhatsApp',                     icon: MessageCircle, roles: ['SUPER_ADMIN'] },
  { group: 'Configuration', href: '/admin/config?tab=integrations', label: 'Integrations',                 icon: KeyRound,      roles: ['SUPER_ADMIN'] },
  { group: 'Configuration', href: '/admin/config?tab=calling',      label: 'Calling (Envo)',               icon: PhoneCall,     roles: ['SUPER_ADMIN'] },
]

// ─── Helpers ──────────────────────────────────────────────────────────────────

/** ctx.phone: this person has an Envo extension (items with orPhone show for them). */
export function canSee(item, session, ctx = {}) {
  const role = session?.user?.role
  if (!role || !STAFF.includes(role)) return false
  if (item.roles && !item.roles.includes(role)) return false
  if (role === 'SUPER_ADMIN') return true
  if (item.orPhone && ctx.phone) return true
  if (Array.isArray(item.permission)) return item.permission.some(p => canDo(session, p))
  if (item.permission) return canDo(session, item.permission)
  return true
}

/** NAV filtered to what this session can open; empty groups are dropped. */
export function visibleNav(session, ctx = {}) {
  return NAV.flatMap(entry => {
    if (!entry.items) return canSee(entry, session, ctx) ? [entry] : []
    const items = entry.items.filter(i => canSee(i, session, ctx))
    return items.length ? [{ ...entry, items }] : []
  })
}

export function isItemActive(item, pathname, searchParams) {
  if (item.action) return false
  const tab = searchParams?.get('tab') ?? null
  const base = item.basePath ?? item.href.split('?')[0]
  if (item.exact) return pathname === base && !tab
  const onBase = pathname === base || pathname.startsWith(`${base}/`)
  if (item.exclude?.some(p => pathname === p || pathname.startsWith(`${p}/`))) return false
  if (item.tab) return onBase && tab === item.tab
  return onBase
}

/** Best match for the current route: { group, item } (longest href wins). */
export function findActive(pathname, searchParams) {
  let best = null
  const consider = (item, group) => {
    if (!isItemActive(item, pathname, searchParams)) return
    const len = (item.basePath ?? item.href.split('?')[0]).length + (item.tab ? 1 : 0)
    if (!best || len > best.len) best = { group, item, len }
  }
  for (const entry of NAV) {
    if (entry.items) entry.items.forEach(i => consider(i, entry))
    else consider(entry, null)
  }
  ACCOUNT_NAV.forEach(i => consider(i, { label: 'Account' }))
  return best
}

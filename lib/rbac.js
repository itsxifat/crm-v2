/**
 * RBAC — Role-Based Access Control
 *
 * Permission naming convention: [module].[feature].[action]
 * Examples: sales.leads.view  |  projects.create  |  hr.roles.manage
 *
 * All permission strings live here as the single source of truth.
 * Both backend (API routes) and frontend (Sidebar, buttons) use these.
 */

// ─── Module / Permission Definitions ─────────────────────────────────────────

export const PERMISSION_MODULES = [
  {
    key: 'dashboard',
    label: 'Dashboard',
    permissions: [
      { key: 'dashboard.view', label: 'View Dashboard' },
    ],
  },
  {
    key: 'sales',
    label: 'Sales',
    permissions: [
      { key: 'sales.leads.view',         label: 'View Leads' },
      { key: 'sales.leads.create',       label: 'Create Leads' },
      { key: 'sales.leads.update',       label: 'Edit Leads' },
      { key: 'sales.leads.delete',       label: 'Delete Leads' },
      { key: 'sales.leads.assign',       label: 'Assign Leads (sees every lead, not only their own)' },
      { key: 'sales.customers.view',     label: 'View Customers' },
      { key: 'sales.customers.create',   label: 'Add Customers' },
      { key: 'sales.customers.update',   label: 'Edit Customers' },
      { key: 'sales.customers.delete',   label: 'Delete Customers' },
      { key: 'sales.customers.passwordReset', label: 'Approve Client Password Resets' },
      { key: 'sales.quotations.view',    label: 'View Quotations' },
      { key: 'sales.quotations.create',  label: 'Create Quotations' },
      { key: 'sales.quotations.update',  label: 'Edit Quotations' },
      { key: 'sales.quotations.delete',  label: 'Delete Quotations' },
      { key: 'sales.quotations.approve', label: 'Approve Quotations' },
      { key: 'sales.invoices.view',      label: 'View Invoices' },
      { key: 'sales.invoices.create',    label: 'Create Invoices' },
      { key: 'sales.invoices.update',    label: 'Edit Invoices' },
      { key: 'sales.invoices.delete',    label: 'Delete Invoices' },
      { key: 'sales.invoices.send',      label: 'Send Invoices' },
    ],
  },
  {
    key: 'projects',
    label: 'Projects & Tasks',
    permissions: [
      { key: 'projects.view',   label: 'View Projects' },
      { key: 'projects.create', label: 'Create Projects' },
      { key: 'projects.update', label: 'Edit Projects' },
      { key: 'projects.delete', label: 'Delete Projects' },
      { key: 'projects.assign', label: 'Assign Projects (sees every project, not only their own)' },
      { key: 'tasks.view',      label: 'View Tasks' },
      { key: 'tasks.create',    label: 'Create Tasks' },
      { key: 'tasks.update',    label: 'Edit Tasks' },
      { key: 'tasks.delete',    label: 'Delete Tasks' },
      { key: 'tasks.assign',    label: 'Assign Tasks (sees every task, not only their own)' },
      // How everyone does on their tasks: scores, deadlines, stars. People always see their own.
      { key: 'tasks.performance', label: 'View Employee Performance' },
    ],
  },
  {
    // Without either, staff see the tickets they were added to and those of their own
    // projects; a project's manager manages its tickets (lib/support/access.js).
    key: 'support',
    label: 'Support tickets',
    permissions: [
      { key: 'support.view',   label: 'See every support ticket' },
      { key: 'support.manage', label: 'Answer, assign and close every support ticket' },
    ],
  },
  {
    key: 'finance',
    label: 'Finance',
    permissions: [
      { key: 'finance.overview.view',       label: 'Finance Overview' },
      { key: 'finance.transactions.view',   label: 'View Transactions' },
      { key: 'finance.transactions.create', label: 'Add Transactions' },
      { key: 'finance.transactions.update', label: 'Edit Transactions' },
      { key: 'finance.transactions.delete', label: 'Delete Transactions' },
      { key: 'finance.payments.request',    label: 'Request Payments' },
      { key: 'finance.payments.confirm',    label: 'Confirm Payments' },
      { key: 'finance.expenses.submit',     label: 'Submit Expense / Reimbursement' },
      { key: 'finance.salary.view',         label: 'View Salary' },
      { key: 'finance.salary.pay',          label: 'Generate & Pay Salary' },
      { key: 'finance.withdrawals.view',    label: 'View Withdrawals' },
      { key: 'finance.withdrawals.approve', label: 'Approve Withdrawals' },
      { key: 'finance.accounts.view',       label: 'View money accounts & balances' },
      { key: 'finance.accounts.manage',     label: 'Manage money accounts, transfers & movements' },
      { key: 'finance.accounts.reconcile',  label: 'Reconcile bank/wallet statements' },
      { key: 'finance.opening.manage',      label: 'Manage opening balances & go-live' },
      { key: 'finance.periods.lock',        label: 'Lock / unlock accounting periods' },
      { key: 'finance.reports.view',        label: 'Finance Reports' },
      // Without it, finance reports show only the person's own venture (lib/finance/scope.js).
      { key: 'finance.units.all',           label: 'See every venture and product in finance reports' },
    ],
  },
  {
    key: 'tax',
    label: 'Tax & VAT',
    permissions: [
      { key: 'tax.view',           label: 'View tax dashboard, registers & returns' },
      { key: 'tax.manage',         label: 'Manage tax entries, certificates, codes & tax profile' },
      { key: 'tax.deposits.manage',label: 'Record challan deposits (VAT/TDS/advance tax)' },
      { key: 'tax.returns.file',   label: 'Prepare & file VAT / withholding returns' },
      { key: 'tax.notes.manage',   label: 'Issue credit & debit notes (Mushak 6.7/6.8)' },
    ],
  },
  {
    key: 'inventory',
    label: 'Inventory & Assets',
    permissions: [
      { key: 'inventory.view',             label: 'View assets, stock & inventory reports' },
      { key: 'inventory.manage',           label: 'Create/edit assets, categories, locations, stock items' },
      { key: 'inventory.assign',           label: 'Assign, return & transfer assets; issue consumables' },
      { key: 'inventory.purchase',         label: 'Record purchase bills' },
      { key: 'inventory.dispose',          label: 'Sell, scrap, write-off & approve damage' },
      { key: 'inventory.depreciation.run', label: 'Run depreciation' },
      { key: 'inventory.audit',            label: 'Run physical audits' },
    ],
  },
  {
    key: 'hr',
    label: 'HR & People',
    permissions: [
      { key: 'hr.employees.view',    label: 'View Employees' },
      { key: 'hr.employees.create',  label: 'Add Employees' },
      { key: 'hr.employees.update',  label: 'Edit Employees' },
      { key: 'hr.employees.delete',  label: 'Delete Employees' },
      { key: 'hr.freelancers.manage',label: 'Manage Freelancers' },
      { key: 'hr.vendors.manage',    label: 'Manage Vendors' },
      { key: 'hr.agencies.manage',   label: 'Manage Agencies' },
      { key: 'hr.attendance.view',   label: 'View Attendance' },
      { key: 'hr.attendance.manage', label: 'Manage Attendance' },
      { key: 'hr.leaves.view',       label: 'View Leaves' },
      { key: 'hr.leaves.approve',    label: 'Approve Leaves' },
      { key: 'hr.salary.revise',     label: 'Propose salary increments & promotions' },
      { key: 'hr.salary.approve',    label: 'Approve salary increments & promotions' },
      { key: 'hr.roles.manage',      label: 'Manage Roles & Permissions' },
    ],
  },
  {
    // Call logs and recordings from Envo (lib/telephony/calllog.js). Without calls.view a
    // person with an extension still sees the calls they made or took in the CRM.
    key: 'calls',
    label: 'Calls',
    permissions: [
      { key: 'calls.view',              label: 'See every call in Call logs' },
      { key: 'calls.recordings.listen', label: 'Listen to call recordings' },
    ],
  },
  {
    key: 'mail',
    label: 'Mail',
    permissions: [
      { key: 'mail.manage', label: 'Manage mail accounts & use every mailbox' },
    ],
  },
  {
    key: 'organizer',
    label: 'Organizer',
    permissions: [
      { key: 'organizer.view',   label: 'View organizers, calendars, to-dos & notes' },
      { key: 'organizer.manage', label: 'Create & edit organizers, calendars, to-dos & notes' },
    ],
  },
  {
    key: 'analytics',
    label: 'Analytics',
    permissions: [
      { key: 'analytics.reports.view', label: 'View Reports' },
    ],
  },
  {
    key: 'system',
    label: 'System',
    permissions: [
      { key: 'system.config.view',   label: 'View Configuration' },
      { key: 'system.config.update', label: 'Update Configuration' },
      { key: 'system.logs.view',     label: 'View Activity Logs' },
      { key: 'system.push.send',     label: 'Send push notifications to the app' },
    ],
  },
  {
    // Field-level visibility of personal / confidential data. When a role lacks
    // one of these, the matching fields are partially masked (e.g. j•••@gmail.com)
    // in API responses. SUPER_ADMIN holds all of these by default; grant
    // individually to trust a role with specific categories of PII.
    key: 'pii',
    label: 'Confidential Data',
    permissions: [
      { key: 'pii.contact.view',  label: 'View Email & Phone' },
      { key: 'pii.address.view',  label: 'View Addresses' },
      { key: 'pii.identity.view', label: 'View Identity / KYC Numbers' },
      { key: 'pii.financial.view',label: 'View Salaries, Rates & Bank Details' },
      { key: 'pii.export',        label: 'Export Unmasked Data' },
    ],
  },
  {
    key: 'account',
    label: 'Account',
    permissions: [
      { key: 'account.profile.view',       label: 'View Profile' },
      { key: 'account.profile.update',     label: 'Update Profile' },
      { key: 'account.notifications.view', label: 'View Notifications' },
    ],
  },
]

// Flat list of all permission strings (derived from modules above)
export const ALL_PERMISSIONS = PERMISSION_MODULES.flatMap(m => m.permissions.map(p => p.key))

// ─── Default Role Permission Sets ─────────────────────────────────────────────

export const DEFAULT_ROLE_PERMISSIONS = {
  SUPER_ADMIN: ALL_PERMISSIONS,

  MANAGER: [
    'dashboard.view',
    // Sales — full
    'sales.leads.view', 'sales.leads.create', 'sales.leads.update', 'sales.leads.delete', 'sales.leads.assign',
    'sales.customers.view', 'sales.customers.create', 'sales.customers.update',
    'sales.quotations.view', 'sales.quotations.create', 'sales.quotations.update', 'sales.quotations.approve',
    'sales.invoices.view', 'sales.invoices.create', 'sales.invoices.update', 'sales.invoices.delete', 'sales.invoices.send',
    // Projects — all but delete (grant projects.delete to the people who may)
    'projects.view', 'projects.create', 'projects.update', 'projects.assign',
    'tasks.view', 'tasks.create', 'tasks.update', 'tasks.delete', 'tasks.assign', 'tasks.performance',
    // Support tickets — all of them
    'support.view', 'support.manage',
    // Finance — view only + payments
    'finance.overview.view',
    'finance.transactions.view',
    'finance.payments.request', 'finance.payments.confirm', 'finance.expenses.submit',
    'finance.salary.view', 'finance.salary.pay',
    'finance.withdrawals.view', 'finance.withdrawals.approve',
    'finance.accounts.view',
    'finance.reports.view',
    // Tax & VAT — view only
    'tax.view',
    // Inventory & Assets — day-to-day custody (no disposal / depreciation runs)
    'inventory.view', 'inventory.manage', 'inventory.assign', 'inventory.purchase', 'inventory.audit',
    // HR — most (no delete employees, no role management by default)
    'hr.employees.view', 'hr.employees.create', 'hr.employees.update',
    'hr.freelancers.manage', 'hr.vendors.manage', 'hr.agencies.manage',
    'hr.attendance.view', 'hr.attendance.manage',
    'hr.leaves.view', 'hr.leaves.approve',
    // Salary increments — propose; approving stays with a Super Admin by default
    'hr.salary.revise',
    // Organizer — full
    'organizer.view', 'organizer.manage',
    // Calls — every call and its recording
    'calls.view', 'calls.recordings.listen',
    // Analytics
    'analytics.reports.view',
    // System — view only
    'system.config.view', 'system.logs.view',
    // Account
    'account.profile.view', 'account.profile.update', 'account.notifications.view',
  ],

  EMPLOYEE: [
    'dashboard.view',
    // Sales — leads (no delete); quotations create/edit; read-only customers & invoices
    'sales.leads.view', 'sales.leads.create', 'sales.leads.update',
    'sales.customers.view',
    'sales.quotations.view', 'sales.quotations.create', 'sales.quotations.update',
    'sales.invoices.view',
    // Projects — view only
    'projects.view',
    // Tasks — full except delete/assign
    'tasks.view', 'tasks.create', 'tasks.update',
    // Finance — payment request + submit own expenses/reimbursements
    'finance.payments.request', 'finance.expenses.submit',
    // HR — own attendance and leaves
    'hr.attendance.view',
    'hr.leaves.view',
    // Organizer — full
    'organizer.view', 'organizer.manage',
    // Account
    'account.profile.view', 'account.profile.update', 'account.notifications.view',
  ],
}

// ─── Per-User Permission Overrides ────────────────────────────────────────────

/**
 * Apply a person's individual permission overrides on top of a baseline set.
 * Baseline is the assigned custom role's permissions (or the base-role defaults
 * when no custom role is set). `added` grants extra permissions to just this
 * person; `removed` revokes ones the role would otherwise give them.
 *
 *   effective = (base ∪ added) − removed
 *
 * @param {string[]|null|undefined} base — baseline permission strings
 * @param {{ added?: string[], removed?: string[] }|null|undefined} overrides
 * @returns {string[]}
 */
export function applyPermissionOverrides(base, overrides) {
  const set = new Set(Array.isArray(base) ? base : [])
  const added   = Array.isArray(overrides?.added)   ? overrides.added   : []
  const removed = Array.isArray(overrides?.removed) ? overrides.removed : []
  added.forEach(p => set.add(p))
  removed.forEach(p => set.delete(p))
  return [...set]
}

/**
 * Does a person have any individual overrides worth applying?
 * @param {{ added?: string[], removed?: string[] }|null|undefined} overrides
 * @returns {boolean}
 */
export function hasPermissionOverrides(overrides) {
  return !!(overrides?.added?.length || overrides?.removed?.length)
}

// ─── Permission Check Functions ───────────────────────────────────────────────

/**
 * Check if a flat permissions array contains a specific permission.
 * @param {string[]|null|undefined} permissions
 * @param {string} permission
 * @returns {boolean}
 */
export function hasPermission(permissions, permission) {
  if (!Array.isArray(permissions)) return false
  return permissions.includes(permission)
}

/**
 * Check if a flat permissions array contains ANY of the given permissions.
 * @param {string[]|null|undefined} permissions
 * @param {string[]} permissionList
 * @returns {boolean}
 */
export function hasAnyPermission(permissions, permissionList) {
  if (!Array.isArray(permissions)) return false
  return permissionList.some(p => permissions.includes(p))
}

/**
 * Session-level permission check.
 * - SUPER_ADMIN always passes.
 * - External roles (FREELANCER, CLIENT, VENDOR) always fail admin permissions.
 * - EMPLOYEE / MANAGER with a permissions ARRAY (custom role and/or individual
 *   overrides) → that array is authoritative, even when empty (empty = no access).
 * - EMPLOYEE / MANAGER with permissions null/undefined (no custom role, no
 *   overrides) → fall back to DEFAULT_ROLE_PERMISSIONS.
 *
 * @param {object} session — next-auth session object
 * @param {string} permission — e.g. 'sales.leads.create'
 * @returns {boolean}
 */
export function canDo(session, permission) {
  const user = session?.user
  if (!user) return false

  const { role, permissions } = user

  if (role === 'SUPER_ADMIN') return true
  if (['FREELANCER', 'CLIENT', 'VENDOR'].includes(role)) return false

  // A resolved permissions array is authoritative — an EMPTY array means the
  // custom role / overrides grant nothing, so it must NOT fall back to defaults.
  if (Array.isArray(permissions)) {
    return permissions.includes(permission)
  }

  // Only null/undefined (no custom role, no overrides) uses the role defaults.
  return DEFAULT_ROLE_PERMISSIONS[role]?.includes(permission) ?? false
}

/**
 * Check if session user has ANY of the given permissions.
 * @param {object} session
 * @param {string[]} permissionList
 * @returns {boolean}
 */
export function canDoAny(session, permissionList) {
  return permissionList.some(p => canDo(session, p))
}

// Records an EMPLOYEE normally sees only their own of (assigned to them, or on the
// team of). Holding `view` AND `assign` shows them everyone's, unassigned ones
// included — the same rule as attendance (view + manage) and leaves (view + approve).
const OWN_RECORDS = {
  projects: { view: 'projects.view',    assign: 'projects.assign' },
  tasks:    { view: 'tasks.view',       assign: 'tasks.assign' },
  leads:    { view: 'sales.leads.view', assign: 'sales.leads.assign' },
}

/**
 * Must this person be limited to their own projects / tasks / leads?
 * Use it for every row filter on these records instead of testing the base role,
 * so a custom role or personal permissions decide what an EMPLOYEE can monitor.
 * Only says how far the view reaches: still check the `view` permission itself.
 *
 * @param {object} session
 * @param {'projects'|'tasks'|'leads'} records
 * @returns {boolean}
 */
export function seesOnlyOwn(session, records) {
  if (session?.user?.role !== 'EMPLOYEE') return false
  const { view, assign } = OWN_RECORDS[records]
  return !(canDo(session, view) && canDo(session, assign))
}

/**
 * Full access: a Super Admin, or someone with every permission switched on.
 * Only for actions that have no permission of their own (deleting a freelancer,
 * agency or vendor). Credentials, logins and integration settings are not covered:
 * those stay with a Super Admin.
 *
 * @param {object} session
 * @returns {boolean}
 */
export function hasFullAccess(session) {
  return ALL_PERMISSIONS.every(p => canDo(session, p))
}

/**
 * May this person manage the freelancers / agencies engaged on any project, and what
 * they are paid? Managers by role; an EMPLOYEE who sees every project and holds
 * hr.freelancers.manage. A project's own manager is allowed separately, per project.
 *
 * @param {object} session
 * @returns {boolean}
 */
export function canManageEngagements(session) {
  const role = session?.user?.role
  if (role === 'SUPER_ADMIN' || role === 'MANAGER') return true
  return role === 'EMPLOYEE' && !seesOnlyOwn(session, 'projects') && canDo(session, 'hr.freelancers.manage')
}

/**
 * Returns a 403 NextResponse if the session lacks the given permission.
 * Returns null if access is granted (proceed normally).
 *
 * Usage in API routes:
 *   const denied = requirePerm(session, 'sales.leads.create')
 *   if (denied) return denied
 *
 * @param {object} session
 * @param {string} permission
 * @returns {NextResponse|null}
 */
export function requirePerm(session, permission) {
  if (!session) {
    const { NextResponse } = require('next/server')
    return NextResponse.json({ error: 'Unauthorised' }, { status: 401 })
  }
  if (!canDo(session, permission)) {
    const { NextResponse } = require('next/server')
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }
  return null
}

// Internal (staff) roles — everything else (CLIENT/FREELANCER/VENDOR) is external.
const STAFF_ROLES = ['SUPER_ADMIN', 'MANAGER', 'EMPLOYEE']

/**
 * Server-side guard for admin/staff-only endpoints. Middleware does NOT enforce
 * roles on /api routes, so admin data endpoints must guard themselves or any
 * authenticated user (including clients/freelancers/vendors) can read them.
 *
 * Returns a 401/403 NextResponse to short-circuit, or null to proceed.
 *
 * Usage:
 *   const denied = requireStaff(session); if (denied) return denied
 *
 * @param {object} session — next-auth session object
 * @returns {NextResponse|null}
 */
export function requireStaff(session) {
  const { NextResponse } = require('next/server')
  if (!session) return NextResponse.json({ error: 'Unauthorised' }, { status: 401 })
  if (!STAFF_ROLES.includes(session.user?.role)) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }
  return null
}

/**
 * Stricter guard for HR / vendor / finance-sensitive endpoints — SUPER_ADMIN or
 * MANAGER only (excludes EMPLOYEE). Returns a 401/403 NextResponse or null.
 */
export function requireManager(session) {
  const { NextResponse } = require('next/server')
  if (!session) return NextResponse.json({ error: 'Unauthorised' }, { status: 401 })
  if (!['SUPER_ADMIN', 'MANAGER'].includes(session.user?.role)) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }
  return null
}

// ─── Route → Permission Map ───────────────────────────────────────────────────
// Single source of truth for which permission is required to *open* an admin
// page. Consumed by the client-side <RouteGuard> (blocks direct-URL access to a
// page the user's role/permissions don't allow) so the frontend enforcement
// matches the sidebar visibility and the API-route guards.
//
// Matched by longest path prefix, so more specific routes must come first.
// A route with `null` permission is always reachable for staff (e.g. own profile).
export const ROUTE_PERMISSIONS = [
  // Sales
  { path: '/admin/leads',             perm: 'sales.leads.view' },
  { path: '/admin/clients',           perm: 'sales.customers.view' },
  { path: '/admin/products',          perm: 'sales.customers.view' },
  { path: '/admin/password-requests', perm: 'sales.customers.passwordReset' },
  { path: '/admin/quotations',        perm: 'sales.quotations.view' },
  { path: '/admin/invoices',          perm: 'sales.invoices.view' },
  // Projects & tasks
  { path: '/admin/projects',          perm: 'projects.view' },
  { path: '/admin/tasks',             perm: 'tasks.view' },
  // Support — open to all staff: the API limits them to their own tickets.
  { path: '/admin/support',           perm: null },
  // Finance — the accounts page hosts several tabs, each reached from its own
  // permissioned sidebar link and self-gated in-page. Entry is allowed if the
  // user holds ANY finance tab permission (array = any-of).
  { path: '/admin/accounts',          perm: [
    'finance.overview.view', 'finance.transactions.view',
    'finance.payments.confirm', 'finance.payments.request',
    'finance.withdrawals.view', 'finance.reports.view',
  ] },
  { path: '/admin/my-expenses',       perm: 'finance.expenses.submit' },
  { path: '/admin/salary',            perm: 'finance.salary.view' },
  { path: '/admin/finance/accounts',         perm: ['finance.accounts.view', 'finance.accounts.manage', 'finance.accounts.reconcile'] },
  { path: '/admin/finance/opening-balances', perm: ['finance.opening.manage', 'finance.periods.lock'] },
  // Tax & VAT — settings need manage; everything else view (or manage)
  { path: '/admin/tax',               perm: ['tax.view', 'tax.manage'] },
  { path: '/admin/tax/settings',      perm: ['tax.manage'] },
  { path: '/admin/tax/notes',         perm: ['tax.view', 'tax.manage', 'tax.notes.manage'] },
  // Inventory & Assets
  { path: '/admin/inventory',          perm: ['inventory.view', 'inventory.manage'] },
  { path: '/admin/inventory/settings', perm: ['inventory.manage'] },
  { path: '/admin/inventory/purchases', perm: ['inventory.view', 'inventory.purchase'] },
  { path: '/admin/inventory/audits',   perm: ['inventory.audit', 'inventory.manage'] },
  // QR labels resolve here; the page itself sends staff without inventory.view to My Assets.
  { path: '/admin/inventory/assets/tag', perm: null },
  // Self-service: every staff member sees the equipment assigned to them.
  { path: '/admin/my-assets',          perm: null },
  // HR & People
  { path: '/admin/employees',         perm: 'hr.employees.view' },
  { path: '/admin/freelancers',       perm: 'hr.freelancers.manage' },
  { path: '/admin/vendors',           perm: 'hr.vendors.manage' },
  { path: '/admin/agencies',          perm: 'hr.agencies.manage' },
  { path: '/admin/details',           perm: ['hr.employees.update', 'hr.freelancers.manage', 'hr.agencies.manage'] },
  { path: '/admin/attendance',        perm: 'hr.attendance.view' },
  { path: '/admin/leaves',            perm: 'hr.leaves.view' },
  { path: '/admin/salary-increments', perm: ['hr.salary.revise', 'hr.salary.approve'] },
  { path: '/admin/roles',             perm: 'hr.roles.manage' },
  // Analytics
  { path: '/admin/reports',           perm: 'analytics.reports.view' },
  // System
  { path: '/admin/config',            perm: 'system.config.view' },
  { path: '/admin/settings',          perm: 'system.config.view' },
  { path: '/admin/activity-logs',     perm: 'system.logs.view' },
  { path: '/admin/push',              perm: 'system.push.send' },
  // Mail — the mailbox is open to all staff (access is per assigned account);
  // account administration needs mail.manage.
  { path: '/admin/mail',              perm: null },
  { path: '/admin/mail/accounts',     perm: 'mail.manage' },
  // Organizer
  { path: '/admin/organizer',         perm: 'organizer.view' },
  // Account — always reachable so anyone can complete their own profile/KYC.
  { path: '/admin/profile',           perm: null },
  { path: '/admin/notifications',     perm: 'account.notifications.view' },
  { path: '/admin/account',           perm: 'account.profile.view' },
]

/**
 * Resolve the permission required to open a given admin pathname.
 * Returns the permission string, or null when the route is unmapped or
 * intentionally open (e.g. the dashboard root and own-profile pages).
 * @param {string} pathname
 * @returns {string|null}
 */
export function getRoutePermission(pathname) {
  if (!pathname) return null
  // Longest-prefix wins so /admin/leads/123 resolves the same as /admin/leads.
  const match = ROUTE_PERMISSIONS
    .filter(r => pathname === r.path || pathname.startsWith(`${r.path}/`))
    .sort((a, b) => b.path.length - a.path.length)[0]
  return match ? match.perm : null
}

/**
 * Get all permissions that belong to a specific top-level module.
 * @param {string} moduleKey — e.g. 'sales', 'finance', 'hr'
 * @returns {string[]}
 */
export function getModulePermissions(moduleKey) {
  const mod = PERMISSION_MODULES.find(m => m.key === moduleKey)
  return mod ? mod.permissions.map(p => p.key) : []
}

/**
 * Get the human-readable label for a permission string.
 * @param {string} permKey
 * @returns {string}
 */
export function getPermissionLabel(permKey) {
  for (const mod of PERMISSION_MODULES) {
    const found = mod.permissions.find(p => p.key === permKey)
    if (found) return found.label
  }
  return permKey
}

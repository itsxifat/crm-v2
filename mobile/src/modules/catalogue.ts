/** Every module of the CRM. `web` ones open the CRM page inside the app, already signed in. */
import {
  Activity, AtSign, Banknote, BarChart3, BellRing, BookOpen, Boxes, Briefcase, Building2, Calculator, CalendarDays, CalendarRange, CheckCheck, ClipboardCheck,
  ClipboardList, Clock, FileCheck, FileMinus, FileSignature, FileSpreadsheet, FileText, Inbox, KeyRound, Landmark, Laptop, LineChart, ListChecks, Mail, Package, PackageCheck, Percent, PhoneCall,
  PieChart, Receipt, ScanLine, Scale, Settings2, ShieldCheck, ShoppingCart, SlidersHorizontal, TrendingUp, UserCheck, UserCog, UserCircle, Users, ArrowRightLeft, type LucideIcon,
} from 'lucide-react-native';

export type Module = { key: string; label: string; icon: LucideIcon; perm?: string | string[]; to?: string; web?: string; words?: string; needs?: 'mail' | 'phone' };
export type ModuleGroup = { label: string; items: Module[] };

export const MODULES: ModuleGroup[] = [
  { label: 'Everyday', items: [
    { key: 'organizer', label: 'Organizer', icon: CalendarRange, perm: 'organizer.view', to: '/organizer', words: 'calendar events to-do notes' },
    { key: 'mail', label: 'Mail', icon: Mail, web: '/admin/mail', needs: 'mail', words: 'email inbox' },
    { key: 'tasks', label: 'Tasks', icon: ClipboardList, perm: 'tasks.view', to: '/list/tasks', words: 'to-do work' },
    { key: 'projects', label: 'Projects', icon: Briefcase, perm: 'projects.view', to: '/list/projects', words: 'jobs work' },
    { key: 'my-assets', label: 'My equipment', icon: PackageCheck, to: '/list/my-assets', words: 'assets laptop' },
    { key: 'scan', label: 'Scan a label', icon: ScanLine, perm: ['inventory.view', 'inventory.manage'], to: '/scan', words: 'qr asset barcode' },
  ] },
  { label: 'Sales', items: [
    { key: 'leads', label: 'Leads', icon: TrendingUp, perm: 'sales.leads.view', to: '/list/leads', words: 'pipeline prospects' },
    { key: 'clients', label: 'Customers', icon: UserCheck, perm: 'sales.customers.view', to: '/list/clients', words: 'clients companies' },
    { key: 'quotations', label: 'Quotations', icon: FileSignature, perm: 'sales.quotations.view', to: '/list/quotations', words: 'quotes estimates proposals' },
    { key: 'invoices', label: 'Invoices', icon: FileText, perm: 'sales.invoices.view', to: '/list/invoices', words: 'bills receivables' },
    { key: 'calls', label: 'Call log', icon: PhoneCall, perm: 'calls.view', needs: 'phone', to: '/list/calls', words: 'phone' },
    { key: 'password-requests', label: 'Password resets', icon: KeyRound, perm: 'sales.customers.passwordReset', web: '/admin/password-requests' },
  ] },
  { label: 'Finance', items: [
    { key: 'finance', label: 'Overview', icon: PieChart, perm: 'finance.overview.view', to: '/finance', words: 'money summary' },
    { key: 'accounts', label: 'Money accounts', icon: Landmark, perm: ['finance.accounts.view', 'finance.accounts.manage', 'finance.accounts.reconcile'], to: '/list/accounts', words: 'bank cash bkash balance' },
    { key: 'transactions', label: 'Transactions', icon: ArrowRightLeft, perm: 'finance.transactions.view', to: '/list/transactions', words: 'ledger income expense' },
    { key: 'expenses', label: 'Payment requests', icon: Inbox, perm: 'finance.payments.request', to: '/list/expenses', words: 'expenses bills pay' },
    { key: 'my-expenses', label: 'My expenses', icon: Receipt, perm: 'finance.expenses.submit', to: '/list/my-expenses', words: 'claim reimbursement' },
    { key: 'salary', label: 'Salary', icon: Banknote, perm: 'finance.salary.view', to: '/list/salary', words: 'payroll payslip' },
    { key: 'pl', label: 'Profit & loss', icon: LineChart, perm: 'finance.reports.view', web: '/admin/accounts?tab=pl', words: 'report' },
    { key: 'units', label: 'Ventures & products', icon: BarChart3, perm: 'finance.reports.view', web: '/admin/accounts?tab=units' },
    { key: 'opening', label: 'Opening balances', icon: Scale, perm: ['finance.opening.manage', 'finance.periods.lock'], web: '/admin/finance/opening-balances' },
  ] },
  { label: 'People', items: [
    { key: 'employees', label: 'Employees', icon: Users, perm: 'hr.employees.view', to: '/list/employees', words: 'staff team hr' },
    { key: 'leaves', label: 'Leave', icon: Clock, perm: 'hr.leaves.view', to: '/list/leaves', words: 'holiday vacation time off' },
    { key: 'attendance', label: 'Attendance', icon: CalendarDays, perm: 'hr.attendance.view', to: '/attendance', words: 'presence' },
    { key: 'freelancers', label: 'Freelancers', icon: UserCog, perm: 'hr.freelancers.manage', to: '/list/freelancers', words: 'contractors' },
    { key: 'vendors', label: 'Vendors', icon: Building2, perm: 'hr.vendors.manage', to: '/list/vendors', words: 'suppliers' },
    { key: 'agencies', label: 'Agencies', icon: Landmark, perm: 'hr.agencies.manage', web: '/admin/agencies' },
    { key: 'increments', label: 'Salary increments', icon: TrendingUp, perm: ['hr.salary.revise', 'hr.salary.approve'], web: '/admin/salary-increments' },
    { key: 'roles', label: 'Roles', icon: ShieldCheck, perm: 'hr.roles.manage', web: '/admin/roles' },
  ] },
  { label: 'Inventory', items: [
    { key: 'inventory', label: 'Overview', icon: Package, perm: ['inventory.view', 'inventory.manage'], web: '/admin/inventory' },
    { key: 'assets', label: 'Assets', icon: Laptop, perm: ['inventory.view', 'inventory.manage'], to: '/list/assets', words: 'equipment' },
    { key: 'stock', label: 'Consumables', icon: Boxes, perm: ['inventory.view', 'inventory.manage'], web: '/admin/inventory/stock', words: 'supplies' },
    { key: 'purchases', label: 'Purchases', icon: ShoppingCart, perm: ['inventory.view', 'inventory.purchase'], web: '/admin/inventory/purchases', words: 'bills buying' },
    { key: 'audits', label: 'Audits', icon: ClipboardCheck, perm: ['inventory.audit', 'inventory.manage'], web: '/admin/inventory/audits' },
    { key: 'inv-reports', label: 'Reports', icon: BarChart3, perm: ['inventory.view', 'inventory.manage'], web: '/admin/inventory/reports' },
    { key: 'inv-settings', label: 'Settings', icon: SlidersHorizontal, perm: 'inventory.manage', web: '/admin/inventory/settings' },
  ] },
  { label: 'Tax & VAT', items: [
    { key: 'tax', label: 'Overview', icon: Calculator, perm: ['tax.view', 'tax.manage'], web: '/admin/tax' },
    { key: 'vat', label: 'VAT return', icon: FileSpreadsheet, perm: ['tax.view', 'tax.manage'], web: '/admin/tax/vat-return', words: 'mushak' },
    { key: 'registers', label: 'Registers', icon: BookOpen, perm: ['tax.view', 'tax.manage'], web: '/admin/tax/registers' },
    { key: 'withholding', label: 'Withholding', icon: Percent, perm: ['tax.view', 'tax.manage'], web: '/admin/tax/withholding', words: 'tds vds' },
    { key: 'certificates', label: 'Certificates', icon: FileCheck, perm: ['tax.view', 'tax.manage'], web: '/admin/tax/certificates' },
    { key: 'notes', label: 'Credit & debit notes', icon: FileMinus, perm: ['tax.view', 'tax.manage', 'tax.notes.manage'], web: '/admin/tax/notes' },
    { key: 'tax-ledger', label: 'Tax ledger', icon: ListChecks, perm: ['tax.view', 'tax.manage'], web: '/admin/tax/entries' },
    { key: 'tax-settings', label: 'Settings', icon: Settings2, perm: 'tax.manage', web: '/admin/tax/settings' },
  ] },
  { label: 'System', items: [
    { key: 'push', label: 'Send a notification', icon: BellRing, perm: 'system.push.send', to: '/broadcast', words: 'push announcement message' },
    { key: 'activity', label: 'Activity log', icon: Activity, perm: 'system.logs.view', to: '/list/activity', words: 'audit history' },
    { key: 'config', label: 'Configuration', icon: Settings2, perm: 'system.config.view', web: '/admin/config', words: 'settings setup' },
    { key: 'mail-accounts', label: 'Mail accounts', icon: AtSign, perm: 'mail.manage', web: '/admin/mail/accounts' },
    { key: 'profile', label: 'My profile', icon: UserCircle, web: '/admin/profile', words: 'documents kyc' },
  ] },
];

export const APPROVALS_ICON = CheckCheck;
export const webRoute = (to: string, title?: string) => `/web?to=${encodeURIComponent(to)}${title ? `&title=${encodeURIComponent(title)}` : ''}`;
export const routeOf = (m: Module) => m.to ?? webRoute(m.web!, m.label);

export function visibleModules(can: (p?: string | string[]) => boolean, modules: { mail: boolean; phone: boolean }) {
  return MODULES.map((g) => ({ ...g, items: g.items.filter((m) => {
    // Everyone with a phone sees their own calls; everyone with a mailbox, their mail.
    if (m.needs === 'phone') return modules.phone || can(m.perm);
    if (m.needs === 'mail') return modules.mail;
    return can(m.perm);
  }) })).filter((g) => g.items.length);
}

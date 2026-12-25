/** Where a CRM link (from a notification, a search result, a feed) opens in the app. */
import { webRoute } from '@/modules/catalogue';

const ID = '([a-f0-9]{24})';
const RULES: [RegExp, (m: RegExpExecArray, q: URLSearchParams) => string | null][] = [
  [/^\/admin\/?$/, () => '/'],
  [/^\/admin\/tasks$/, (_m, q) => (q.get('task') ? `/task/${q.get('task')}` : '/list/tasks')],
  [new RegExp(`^/admin/projects/${ID}$`), (m, q) => `/project/${m[1]}${q.get('tab') ? `?tab=${q.get('tab')}` : ''}`],
  [new RegExp(`^/admin/leads/${ID}$`), (m) => `/lead/${m[1]}`],
  [new RegExp(`^/admin/clients/${ID}$`), (m) => `/client/${m[1]}`],
  [new RegExp(`^/admin/invoices/${ID}$`), (m) => `/invoice/${m[1]}`],
  [new RegExp(`^/admin/employees/${ID}$`), (m) => `/record/employees/${m[1]}`],
  [new RegExp(`^/admin/quotations/${ID}$`), (m) => `/record/quotations/${m[1]}`],
  [new RegExp(`^/admin/vendors/${ID}$`), (m) => `/record/vendors/${m[1]}`],
  [new RegExp(`^/admin/freelancers/${ID}$`), (m) => `/record/freelancers/${m[1]}`],
  [new RegExp(`^/admin/inventory/assets/${ID}$`), (m) => `/record/assets/${m[1]}`],
  [new RegExp(`^/admin/organizer/${ID}$`), (_m, q) => `/organizer?tab=${{ todo: 'todos', notes: 'notes' }[q.get('tab') ?? ''] ?? 'agenda'}`],
  [/^\/admin\/organizer$/, () => '/organizer'],
  [/^\/admin\/accounts$/, (_m, q) => (q.get('expense') ? `/record/expenses/${q.get('expense')}` : q.get('tab') === 'requests' ? '/list/expenses' : q.get('tab') === 'confirmations' ? '/inbox' : q.get('tab') === 'transactions' ? '/list/transactions' : q.get('tab') ? null : '/finance')],
  [/^\/admin\/my-expenses$/, (_m, q) => (q.get('expense') ? `/record/my-expenses/${q.get('expense')}` : '/list/my-expenses')],
  [/^\/admin\/notifications$/, () => '/inbox?tab=news'],
  [/^\/admin\/attendance$/, () => '/attendance'],
  [/^\/admin\/push$/, () => '/broadcast'],
  [/^\/admin\/my-assets$/, () => '/list/my-assets'],
  [/^\/admin\/finance\/accounts$/, () => '/list/accounts'],
  [/^\/admin\/inventory\/assets$/, () => '/list/assets'],
  [/^\/admin\/(leads|clients|invoices|projects|quotations|leaves|employees|vendors|freelancers|salary|calls)$/, (m) => `/list/${m[1]}`],
  [/^\/client\/?$/, () => '/'],
  [new RegExp(`^/client/projects/${ID}$`), (m) => `/portal/project/${m[1]}`],
  [new RegExp(`^/client/invoices/${ID}$`), (m) => `/portal/invoice/${m[1]}`],
  [/^\/client\/projects$/, () => '/work'],
  [/^\/client\/invoices$/, () => '/inbox'],
  [/^\/freelancer\/?$/, () => '/'],
  [/^\/vendor\/?$/, () => '/'],
];

export function resolveLink(link?: string | null): string | null {
  if (!link || !link.startsWith('/') || link.startsWith('//')) return null;
  const [path, search = ''] = link.split('#')[0]!.split('?');
  const q = new URLSearchParams(search);
  for (const [re, to] of RULES) { const m = re.exec(path!.length > 1 ? path!.replace(/\/$/, '') : path!); if (m) { const r = to(m, q); if (r) return r; break; } }
  return webRoute(link);
}

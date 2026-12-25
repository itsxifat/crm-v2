/** Every "new" and "edit" form: its fields, and the request it turns into. */
import type { Rec } from '@/lib/api';
import type { Me } from '@/lib/session';
import { dayKey, dayStartISO, sentence } from '@/lib/format';
import { CLIENTS, PEOPLE, PROJECTS, type Option } from '@/ui';
import { labelOf } from '@/lib/status';
import { LEAD_STATUS, TASK_STATUS } from './lists';

type Ctx = { me: Me; config: Rec; params: Rec };
export type FormField = {
  key: string; label: string; type: 'text' | 'long' | 'money' | 'email' | 'phone' | 'date' | 'time' | 'select' | 'remote' | 'toggle' | 'photo';
  optional?: boolean; hint?: string; placeholder?: string; options?: Option[] | ((c: Ctx, v: Rec) => Option[]); remote?: typeof PEOPLE;
  show?: (v: Rec, c: Ctx) => boolean; perm?: string; valueLabel?: (v: Rec) => string | null;
};
export type FormDef = {
  title: string; edit?: string; submit: string; done: string; fields: FormField[]; needsConfig?: boolean;
  start?: (c: Ctx) => Rec; load?: { path: (id: string) => string; toValues: (r: Rec) => Rec };
  request: (v: Rec, c: Ctx) => { method: 'POST' | 'PUT' | 'PATCH'; path: string; body: Rec };
  check?: (v: Rec) => Record<string, string | undefined>; refresh: string[]; opens?: (saved: Rec) => string | null;
};

const pick = (...v: string[]): Option[] => v.map((x) => ({ value: x, label: labelOf(x) }));
const PRIORITY = pick('LOW', 'MEDIUM', 'HIGH', 'URGENT');
const num = (v: unknown) => (v === '' || v == null ? null : Number(String(v).replace(/,/g, '')));
const id = (r: any) => (r && typeof r === 'object' ? String(r.id ?? r._id) : r ?? null);
const day = (d: any) => (d ? dayKey(d) : null);
const words = (list: any): Option[] => (list ?? []).map((x: any) => (typeof x === 'string' ? { value: x, label: x } : { value: x.id ?? x.value ?? x.label, label: x.label ?? x.id })).filter((o: Option) => o.value);
const ventures = (c: Ctx): Option[] => (c.config.ventures ?? []).filter((v: Rec) => v.active !== false).map((v: Rec) => ({ value: v.id, label: v.label }));
export const unitOptions = (config: Rec): Option[] => [
  ...(config.ventures ?? []).filter((v: Rec) => v.active !== false).map((v: Rec) => ({ value: `VENTURE:${v.id}`, label: v.label })),
  ...(config.products ?? []).filter((v: Rec) => v.active !== false).map((v: Rec) => ({ value: `PRODUCT:${v.id}`, label: v.label })),
  { value: 'COMPANY', label: 'Company / shared' },
];

export const FORMS: Record<string, FormDef> = {
  task: {
    title: 'New task', edit: 'Edit task', submit: 'Save task', done: 'Task saved', refresh: ['/api/tasks', '/api/projects', '/api/mobile/home'],
    start: (c) => ({ priority: 'MEDIUM', status: 'TODO', projectId: c.params.projectId ?? null }),
    fields: [
      { key: 'title', label: 'Task', type: 'text', placeholder: 'What needs doing' },
      { key: 'projectId', label: 'Project', type: 'remote', remote: PROJECTS, valueLabel: (v) => v._project },
      { key: 'assignedEmployeeId', label: 'Assigned to', type: 'remote', remote: PEOPLE, optional: true, valueLabel: (v) => v._person },
      { key: 'dueDate', label: 'Due', type: 'date', optional: true },
      { key: 'priority', label: 'Priority', type: 'select', options: PRIORITY },
      { key: 'status', label: 'Status', type: 'select', options: pick(...TASK_STATUS), show: (v) => !!v._id },
      { key: 'description', label: 'Details', type: 'long', optional: true },
    ],
    load: { path: (x) => `/api/tasks/${x}`, toValues: (t) => ({ _id: id(t), title: t.title, projectId: id(t.projectId), _project: t.projectId?.name, assignedEmployeeId: id(t.assignedEmployeeId), _person: t.assignedEmployeeId?.userId?.name, dueDate: day(t.dueDate), priority: t.priority, status: t.status, description: t.description ?? '' }) },
    request: (v) => {
      const body: Rec = { title: v.title.trim(), description: v.description?.trim() || null, priority: v.priority, status: v.status, assignedEmployeeId: v.assignedEmployeeId || null, dueDate: v.dueDate ? new Date(`${v.dueDate}T12:00:00Z`).toISOString() : null };
      return v._id ? { method: 'PUT', path: `/api/tasks/${v._id}`, body } : { method: 'POST', path: '/api/tasks', body: { ...body, projectId: v.projectId } };
    },
    opens: (t) => `/task/${id(t)}`,
  },
  lead: {
    title: 'New lead', edit: 'Edit lead', submit: 'Save lead', done: 'Lead saved', needsConfig: true, refresh: ['/api/leads', '/api/mobile/home', '/api/dashboard'],
    start: () => ({ status: 'NEW', priority: 'NORMAL' }),
    fields: [
      { key: 'name', label: 'Name', type: 'text' },
      { key: 'company', label: 'Company', type: 'text', optional: true },
      { key: 'phone', label: 'Phone', type: 'phone', optional: true },
      { key: 'email', label: 'Email', type: 'email', optional: true },
      { key: 'value', label: 'Value', type: 'money', optional: true },
      { key: 'followUpDate', label: 'Follow up on', type: 'date', optional: true },
      { key: 'assignedToId', label: 'Assigned to', type: 'remote', remote: PEOPLE, optional: true, perm: 'sales.leads.assign', valueLabel: (v) => v._person },
      { key: 'priority', label: 'Priority', type: 'select', options: pick('LOW', 'NORMAL', 'HIGH', 'URGENT') },
      { key: 'status', label: 'Stage', type: 'select', options: pick(...LEAD_STATUS), show: (v) => !v._id },
      { key: 'source', label: 'Source', type: 'select', optional: true, options: (c) => words(c.config.leadSources) },
      { key: 'notes', label: 'Notes', type: 'long', optional: true },
    ],
    load: { path: (x) => `/api/leads/${x}`, toValues: (l) => ({ _id: id(l), name: l.name, company: l.company ?? '', phone: l.phone ?? '', email: l.email ?? '', value: l.value != null ? String(l.value) : '', followUpDate: day(l.followUpDate), assignedToId: id(l.assignedToId), _person: l.assignedToId?.userId?.name, priority: l.priority, status: l.status, source: l.source, notes: l.notes ?? '' }) },
    request: (v, c) => {
      const body: Rec = { name: v.name.trim(), company: v.company?.trim() || null, phone: v.phone?.trim() || null, email: v.email?.trim() || null, value: num(v.value), followUpDate: v.followUpDate || null, priority: v.priority, source: v.source || null, notes: v.notes?.trim() || null };
      if (c.me.permissions.includes('*') || c.me.permissions.includes('sales.leads.assign')) body.assignedToId = v.assignedToId || null;
      return v._id ? { method: 'PUT', path: `/api/leads/${v._id}`, body } : { method: 'POST', path: '/api/leads', body: { ...body, status: v.status } };
    },
    opens: (l) => `/lead/${id(l)}`,
  },
  client: {
    title: 'New customer', submit: 'Save customer', done: 'Customer added', refresh: ['/api/clients'],
    start: () => ({ clientType: 'COMPANY', priority: 'MEDIUM' }),
    fields: [
      { key: 'name', label: 'Contact person', type: 'text' },
      { key: 'email', label: 'Email', type: 'email', hint: 'They sign in to the client portal with it' },
      { key: 'phone', label: 'Phone', type: 'phone', optional: true },
      { key: 'company', label: 'Company', type: 'text', optional: true },
      { key: 'industry', label: 'Industry', type: 'text', optional: true },
      { key: 'address', label: 'Address', type: 'long', optional: true },
    ],
    request: (v) => ({ method: 'POST', path: '/api/clients', body: { name: v.name.trim(), email: v.email.trim(), phone: v.phone?.trim() || null, company: v.company?.trim() || null, clientType: v.company?.trim() ? 'COMPANY' : 'INDIVIDUAL', industry: v.industry?.trim() || null, address: v.address?.trim() || null } }),
    opens: (x) => `/client/${id(x)}`,
  },
  project: {
    title: 'New project', submit: 'Create project', done: 'Project created', needsConfig: true, refresh: ['/api/projects', '/api/dashboard'],
    start: (c) => ({ projectType: 'FIXED', priority: 'MEDIUM', startDate: dayKey(), clientId: c.params.clientId ?? null }),
    fields: [
      { key: 'name', label: 'Project', type: 'text' },
      { key: 'clientId', label: 'Customer', type: 'remote', remote: CLIENTS },
      { key: 'venture', label: 'Venture', type: 'select', options: ventures },
      { key: 'category', label: 'Service', type: 'select', options: (c, v) => { const s = c.config.services?.[v.venture]; const list = Array.isArray(s) ? s : s && typeof s === 'object' ? Object.keys(s) : []; const out = words(list.map((x: any) => (typeof x === 'string' ? x : x.category ?? x.label ?? x.name))); return out.length ? out : [{ value: 'General', label: 'General' }]; } },
      { key: 'projectType', label: 'Billing', type: 'select', options: [{ value: 'FIXED', label: 'One-time' }, { value: 'MONTHLY', label: 'Monthly' }] },
      { key: 'budget', label: 'Value', type: 'money', optional: true },
      { key: 'startDate', label: 'Starts', type: 'date' },
      { key: 'deadline', label: 'Deadline', type: 'date', optional: true, show: (v) => v.projectType !== 'MONTHLY' },
      { key: 'priority', label: 'Priority', type: 'select', options: PRIORITY },
      { key: 'description', label: 'Description', type: 'long', optional: true },
    ],
    request: (v) => ({ method: 'POST', path: '/api/projects', body: { name: v.name.trim(), clientId: v.clientId, venture: v.venture, category: v.category, projectType: v.projectType, budget: num(v.budget) ?? 0, startDate: v.startDate, deadline: v.projectType === 'MONTHLY' ? null : v.deadline || null, priority: v.priority, description: v.description?.trim() || null } }),
    opens: (p) => `/project/${id(p)}`,
  },
  expense: {
    title: 'Claim an expense', submit: 'Send claim', done: 'Claim sent', needsConfig: true, refresh: ['/api/expenses', '/api/mobile/home'],
    start: (c) => ({ date: dayKey(), projectId: c.params.projectId ?? null }),
    fields: [
      { key: 'invoiceUrl', label: 'Receipt', type: 'photo', optional: true },
      { key: 'title', label: 'What was it for', type: 'text' },
      { key: 'amount', label: 'Amount', type: 'money' },
      { key: 'category', label: 'Category', type: 'select', options: (c) => words(c.config.expenseCategories) },
      { key: 'date', label: 'Expense date', type: 'date' },
      { key: 'projectId', label: 'Project', type: 'remote', remote: PROJECTS, optional: true },
      { key: 'unit', label: 'Charge to', type: 'select', options: (c) => unitOptions(c.config), show: (v) => !v.projectId },
      { key: 'notes', label: 'Notes', type: 'long', optional: true, hint: 'Without a receipt, describe it in at least 30 characters' },
    ],
    check: (v) => (!v.invoiceUrl && (v.notes ?? '').trim().length < 30 ? { notes: 'Add a receipt, or describe it in at least 30 characters' } : {}),
    request: (v) => ({ method: 'POST', path: '/api/expenses', body: { origin: 'REIMBURSEMENT', title: v.title.trim(), amount: num(v.amount), currency: 'BDT', category: v.category, date: v.date, projectId: v.projectId || null, unit: v.projectId ? undefined : v.unit, invoiceUrl: v.invoiceUrl || null, notes: v.notes?.trim() || '' } }),
    opens: (e) => `/record/my-expenses/${id(e)}`,
  },
  leave: {
    title: 'Ask for leave', submit: 'Send request', done: 'Leave requested', refresh: ['/api/leaves', '/api/mobile'],
    start: () => ({ type: 'ANNUAL', startDate: dayKey(), endDate: dayKey() }),
    fields: [
      { key: 'type', label: 'Type', type: 'select', options: ['ANNUAL', 'SICK', 'CASUAL', 'MATERNITY', 'PATERNITY', 'UNPAID', 'OTHER'].map((x) => ({ value: x, label: sentence(x) })) },
      { key: 'startDate', label: 'First day', type: 'date' },
      { key: 'endDate', label: 'Last day', type: 'date' },
      { key: 'reason', label: 'Reason', type: 'long', optional: true },
    ],
    check: (v) => (v.endDate < v.startDate ? { endDate: 'The last day is before the first' } : {}),
    request: (v, c) => ({ method: 'POST', path: '/api/leaves', body: { employeeId: c.me.user.employeeId, type: v.type, startDate: `${v.startDate}T00:00:00.000Z`, endDate: `${v.endDate}T00:00:00.000Z`, reason: v.reason?.trim() || null } }),
  },
  vendor: {
    title: 'New vendor', submit: 'Save vendor', done: 'Vendor added', refresh: ['/api/vendors'],
    fields: [
      { key: 'company', label: 'Company', type: 'text' },
      { key: 'contactName', label: 'Contact person', type: 'text', optional: true },
      { key: 'phone', label: 'Phone', type: 'phone', optional: true },
      { key: 'email', label: 'Email', type: 'email', optional: true },
      { key: 'serviceType', label: 'What they supply', type: 'text', optional: true },
      { key: 'address', label: 'Address', type: 'long', optional: true },
    ],
    request: (v) => ({ method: 'POST', path: '/api/vendors', body: Object.fromEntries(['company', 'contactName', 'phone', 'email', 'serviceType', 'address'].map((k) => [k, v[k]?.trim() || null])) }),
    opens: (x) => `/record/vendors/${id(x)}`,
  },
  event: {
    title: 'New event', edit: 'Edit event', submit: 'Save event', done: 'Event saved', refresh: ['/api/organizer', '/api/mobile/home'],
    start: (c) => ({ calendarId: c.params.calendarId ?? null, date: c.params.day ?? dayKey(), allDay: false, from: '10:00', to: '11:00', repeat: 'NONE' }),
    fields: [
      { key: 'title', label: 'Event', type: 'text' },
      { key: 'calendarId', label: 'Calendar', type: 'select', options: (c) => c.params._calendars ?? [] },
      { key: 'allDay', label: 'All day', type: 'toggle' },
      { key: 'date', label: 'Date', type: 'date' },
      { key: 'from', label: 'Starts', type: 'time', show: (v) => !v.allDay },
      { key: 'to', label: 'Ends', type: 'time', show: (v) => !v.allDay },
      { key: 'location', label: 'Place', type: 'text', optional: true },
      { key: 'repeat', label: 'Repeats', type: 'select', options: ['NONE', 'DAILY', 'WEEKLY', 'MONTHLY', 'YEARLY'].map((x) => ({ value: x, label: x === 'NONE' ? 'Never' : sentence(x) })) },
      { key: 'description', label: 'Notes', type: 'long', optional: true },
    ],
    check: (v) => (!v.allDay && v.to <= v.from ? { to: 'Ends before it starts' } : {}),
    request: (v) => {
      const t = (hm: string) => new Date(Date.parse(dayStartISO(v.date)) + (Number(hm.slice(0, 2)) * 60 + Number(hm.slice(3))) * 60_000).toISOString();
      const body = { calendarId: v.calendarId, title: v.title.trim(), allDay: !!v.allDay, start: v.allDay ? v.date : t(v.from), end: v.allDay ? v.date : t(v.to), location: v.location?.trim() || null, description: v.description?.trim() || null, repeat: v.repeat };
      return { method: 'POST', path: '/api/organizer/events', body };
    },
  },
  todo: {
    title: 'New to-do', submit: 'Add to-do', done: 'To-do added', refresh: ['/api/organizer', '/api/mobile/home'],
    start: (c) => ({ listId: c.params.listId ?? null, priority: 'MEDIUM', dueDate: null }),
    fields: [
      { key: 'title', label: 'To-do', type: 'text' },
      { key: 'listId', label: 'List', type: 'select', options: (c) => c.params._lists ?? [] },
      { key: 'dueDate', label: 'Due', type: 'date', optional: true },
      { key: 'priority', label: 'Priority', type: 'select', options: pick('LOW', 'MEDIUM', 'HIGH') },
      { key: 'notes', label: 'Notes', type: 'long', optional: true },
    ],
    request: (v, c) => ({ method: 'POST', path: '/api/organizer/todos', body: { listId: v.listId, title: v.title.trim(), dueDate: v.dueDate || null, priority: v.priority, notes: v.notes?.trim() || null, assigneeId: c.me.user.id } }),
  },
  note: {
    title: 'New note', edit: 'Edit note', submit: 'Save note', done: 'Note saved', refresh: ['/api/organizer'],
    start: (c) => ({ organizerId: c.params.organizerId ?? null }),
    fields: [
      { key: 'organizerId', label: 'Organizer', type: 'select', options: (c) => c.params._organizers ?? [], show: (v) => !v._id },
      { key: 'title', label: 'Title', type: 'text', optional: true },
      { key: 'content', label: 'Note', type: 'long' },
    ],
    load: { path: (x) => `/api/organizer/notes/${x}`, toValues: (n) => ({ _id: n.id, organizerId: n.organizer?.id, title: n.title ?? '', content: n.content ?? '' }) },
    request: (v) => (v._id ? { method: 'PATCH', path: `/api/organizer/notes/${v._id}`, body: { title: v.title?.trim() || '', content: v.content } } : { method: 'POST', path: '/api/organizer/notes', body: { organizerId: v.organizerId, title: v.title?.trim() || '', content: v.content } }),
  },
  milestone: {
    title: 'New milestone', submit: 'Add milestone', done: 'Milestone added', refresh: ['/api/projects'],
    fields: [{ key: 'title', label: 'Milestone', type: 'text' }, { key: 'dueDate', label: 'Due', type: 'date', optional: true }],
    request: (v, c) => ({ method: 'POST', path: `/api/projects/${c.params.projectId}/milestones`, body: { title: v.title.trim(), dueDate: v.dueDate || null } }),
  },
};

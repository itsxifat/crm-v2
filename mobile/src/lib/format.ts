/** Dates and money as the CRM shows them (Asia/Dhaka, Bangladeshi digit grouping). */
const OFFSET = 6 * 3_600_000;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const SYMBOL: Record<string, string> = { BDT: '৳', USD: '$', EUR: '€', GBP: '£', INR: '₹' };

type When = string | number | Date | null | undefined;
const at = (d: When) => new Date(new Date(d as any).getTime() + OFFSET);
const valid = (d: When) => d != null && d !== '' && !Number.isNaN(new Date(d as any).getTime());

export const dayKey = (d: When = new Date()) => at(d).toISOString().slice(0, 10);
export const shiftDay = (key: string, n: number) => new Date(Date.parse(`${key}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
export const daysFromToday = (d: When) => Math.round((Date.parse(dayKey(d)) - Date.parse(dayKey())) / 86_400_000);
/** A Dhaka calendar day as the ISO instant it starts. */
export const dayStartISO = (key: string) => new Date(Date.parse(`${key}T00:00:00Z`) - OFFSET).toISOString();

export function date(d: When, { year = 'auto' }: { year?: 'auto' | 'always' } = {}) {
  if (!valid(d)) return '';
  const x = at(d);
  const y = x.getUTCFullYear();
  return `${x.getUTCDate()} ${MONTHS[x.getUTCMonth()]}${year === 'always' || y !== at(Date.now()).getUTCFullYear() ? ` ${y}` : ''}`;
}
export function time(d: When) {
  if (!valid(d)) return '';
  const x = at(d);
  const h = x.getUTCHours(), m = x.getUTCMinutes();
  return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
}
export const weekday = (d: When) => DAYS[at(d).getUTCDay()];
export const longDay = (d: When = new Date()) => `${weekday(d)}, ${at(d).getUTCDate()} ${MONTHS[at(d).getUTCMonth()]}`;
export const monthName = (ym: string) => `${MONTHS[Number(ym.slice(5, 7)) - 1]} ${ym.slice(0, 4)}`;

/** Today, Tomorrow, Friday, 3 Jan… */
export function relDay(d: When) {
  if (!valid(d)) return '';
  const n = daysFromToday(d);
  if (n === 0) return 'Today';
  if (n === 1) return 'Tomorrow';
  if (n === -1) return 'Yesterday';
  if (n > 1 && n < 7) return weekday(d);
  return date(d);
}
/** The same, inside a sentence: due today, due 3 Jan. */
export const onDay = (d: When) => { const s = relDay(d); return /^(Today|Tomorrow|Yesterday)$/.test(s) ? s.toLowerCase() : s; };
export function ago(d: When) {
  if (!valid(d)) return '';
  const s = (Date.now() - new Date(d as any).getTime()) / 1000;
  if (s < 60) return 'now';
  if (s < 3600) return `${Math.floor(s / 60)} min`;
  if (s < 86_400) return `${Math.floor(s / 3600)} h`;
  if (s < 7 * 86_400) return `${Math.floor(s / 86_400)} d`;
  return date(d);
}

const group = (n: number, lakh: boolean) => {
  const [int, dec] = Math.abs(n).toFixed(n % 1 ? 2 : 0).split('.');
  const out = lakh && int.length > 3 ? `${int.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ',')},${int.slice(-3)}` : int.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return dec ? `${out}.${dec}` : out;
};
export function money(n: number | null | undefined, currency = 'BDT') {
  if (n == null || Number.isNaN(Number(n))) return '';
  const v = Number(n);
  return `${v < 0 ? '−' : ''}${SYMBOL[currency] ?? `${currency} `}${group(v, currency === 'BDT' || currency === 'INR')}`;
}
/** 12.5 L, 3.2 Cr: for tight spaces. */
export function shortMoney(n: number, currency = 'BDT') {
  const v = Math.abs(n), s = `${n < 0 ? '−' : ''}${SYMBOL[currency] ?? `${currency} `}`;
  const trim = (x: number) => String(Math.round(x * 10) / 10);
  if (currency !== 'BDT') return v >= 1e6 ? `${s}${trim(v / 1e6)}M` : v >= 1e4 ? `${s}${trim(v / 1e3)}K` : money(n, currency);
  return v >= 1e7 ? `${s}${trim(v / 1e7)} Cr` : v >= 1e5 ? `${s}${trim(v / 1e5)} L` : money(n);
}
export const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
export const initials = (name?: string | null) => (name ?? '').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join('') || '?';
export const sentence = (v?: string | null) => { const s = String(v ?? '').replace(/_/g, ' ').toLowerCase(); return s ? s[0]!.toUpperCase() + s.slice(1) : ''; };

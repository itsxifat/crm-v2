import type { Tone } from '@/theme';
import { sentence } from './format';

const TONES: Record<string, Tone> = {
  NEW: 'blue', CONTACTED: 'violet', PROPOSAL_SENT: 'amber', NEGOTIATION: 'orange', WON: 'green', LOST: 'red',
  PENDING: 'amber', ACTIVE: 'green', IN_PROGRESS: 'blue', ON_HOLD: 'neutral', IN_REVIEW: 'violet', REVISION: 'orange', APPROVED: 'green',
  DELIVERED: 'green', COMPLETED: 'green', CANCELLED: 'red', TODO: 'neutral', DRAFT: 'neutral', SENT: 'blue', PARTIALLY_PAID: 'amber', PAID: 'green',
  OVERDUE: 'red', REJECTED: 'red', EXPIRED: 'neutral', EXPIRING_SOON: 'amber', RENEWED: 'green', ACCEPTED: 'green', AUTHORIZED: 'green',
  PENDING_CONFIRMATION: 'amber', CONFIRMED: 'green', PRESENT: 'green', ABSENT: 'red', LATE: 'amber', HALF_DAY: 'orange', ON_LEAVE: 'violet', HOLIDAY: 'neutral',
  IN_STOCK: 'neutral', ASSIGNED: 'blue', IN_REPAIR: 'amber', DAMAGED: 'orange', STOLEN: 'red', RETIRED: 'neutral', OPEN: 'neutral', DONE: 'green',
  VERIFIED: 'green', NOT_SUBMITTED: 'neutral', SUBMITTED: 'amber', NOT_GENERATED: 'neutral', INCOME: 'green', EXPENSE: 'red', RESOLVED: 'green',
  ANSWERED: 'green', MISSED: 'red', LOW: 'neutral', MEDIUM: 'blue', NORMAL: 'blue', HIGH: 'orange', URGENT: 'red',
};
const LABELS: Record<string, string> = { TODO: 'To do', PENDING_CONFIRMATION: 'To confirm', NOT_GENERATED: 'No payslip', IN_STOCK: 'In stock' };

export const toneOf = (v?: string | null): Tone => TONES[String(v ?? '')] ?? 'neutral';
export const labelOf = (v?: string | null) => LABELS[String(v ?? '')] ?? sentence(v);

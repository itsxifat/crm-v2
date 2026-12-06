/**
 * lib/whatsapp/view.js — SERVER-ONLY. WhatsAppMessage rows as the CRM's screens show
 * them: numbers masked for staff without pii.contact.view.
 */
import { maskPhone } from '@/lib/pii'
import { displayNumber } from './phone'
import { KIND_LABELS } from './templates'

export function messageJson(m, { seeContact = false } = {}) {
  const number = m.direction === 'IN' ? m.from : m.to
  const shown = number ? displayNumber(number) : null
  return {
    id:        String(m._id),
    direction: m.direction,
    kind:      m.kind,
    label:     KIND_LABELS[m.kind] ?? m.kind,
    trigger:   m.trigger,
    number:    shown ? (seeContact ? shown : maskPhone(shown)) : null,
    name:      m.toName ?? null,
    status:    m.status,
    error:     m.error?.message ?? null,
    errorCode: m.error?.code ?? null,
    text:      m.text ?? null,
    template:  m.template?.name ?? null,
    createdAt: m.createdAt,
    sentAt:    m.sentAt ?? null,
    deliveredAt: m.deliveredAt ?? null,
    readAt:    m.readAt ?? null,
    failedAt:  m.failedAt ?? null,
    nextAttemptAt: m.status === 'QUEUED' ? (m.nextAttemptAt ?? null) : null,
    by:        m.createdBy && typeof m.createdBy === 'object' ? (m.createdBy.name ?? null) : null,
    invoice:   m.invoiceId && typeof m.invoiceId === 'object' ? { id: String(m.invoiceId._id), number: m.invoiceId.invoiceNumber } : null,
    quotation: m.quotationId && typeof m.quotationId === 'object' ? { id: String(m.quotationId._id), number: m.quotationId.quotationNumber } : null,
  }
}

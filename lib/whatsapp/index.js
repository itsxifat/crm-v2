/**
 * lib/whatsapp — WhatsApp through Meta's Cloud API only (docs/whatsapp.md).
 *
 *   accounts.js   portal invites, onboarding, new accounts, approvals, partner invites
 *   billing.js    quotations, invoices, reminders, payment confirmations, paid invoices
 *
 * The Enfinito Cloud gateway (api.enfinito.cloud) is no longer used.
 */
export {
  sendPortalInviteWhatsApp,
  sendPortalActivatedWhatsApp,
  sendOnboardingWhatsApp,
  sendStaffAccountWhatsApp,
  sendProfileReviewWhatsApp,
  sendProfileApprovedWhatsApp,
  sendPartnerInviteWhatsApp,
} from './accounts'

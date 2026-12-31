/**
 * lib/whatsapp/templates.js — every WhatsApp message the CRM sends, as Meta templates.
 *
 * PURE module (no server imports): the settings screen shows the same wording.
 *
 * Wording and names follow "Enfinito · WhatsApp Message Templates" (October 2026):
 *  - Part 2, billing by bank transfer: enf_svc_invoice, enf_svc_reminder, enf_svc_overdue,
 *    enf_svc_slip_received, enf_svc_payment_received;
 *  - Part 2, client onboarding: enf_portal_invite, enf_portal_activated.
 * Written in the same style for what the pack does not cover: enf_svc_quotation,
 * enf_svc_payment_details, enf_svc_payment_confirmed (cash, cheque, mobile wallet, card),
 * enf_svc_payment_success (online), enf_svc_invoice_paid, and the
 * team / partner messages (enf_staff_onboarding, enf_staff_account, enf_staff_profile_review,
 * enf_profile_approved, enf_partner_invite, enf_details_request, enf_details_update) and the
 * New Year greeting (enf_new_year). No template carries a password (pack, Part 1).
 *
 * Changes to the pack's billing texts, so one template fits every invoice:
 *  - amounts carry their currency in the value ("৳ 45,000", "$ 1,200"), not a fixed ৳;
 *  - the bank lines ([Bank Name]…) are filled from the accounts chosen in
 *    Configuration → WhatsApp → Payment details when the CRM submits the templates;
 *  - "View Invoice" / "View Receipt" open <CRM>/doc/<token>, a page the client opens
 *    without signing in. {{1}} is a random token, not the invoice number, which
 *    anyone could guess;
 *  - invoice, payment details and both reminders also have "Pay Online": the invoice's
 *    Enfinito Pay link <CRM>/pay/<token>, so the client can pay at once instead of only
 *    by bank transfer (a second URL button; Meta allows two).
 * Bracketed values in the pack are set here: "Enfinito" is the company name (Company info),
 * the portal link expires in 7 days (the CRM's activation link).
 *
 * Envo and NCOM bills (Part 3 / Part 4 of the pack: envo_payment_due, envo_payment_reminder,
 * envo_payment_success and the ncom_ ones): their customers pay inside Envo / NCOM, never to
 * the bank or on a CRM link. "Pay Now" opens the product's billing (Envo: the bill itself),
 * "View Invoice" / "View Receipt" the CRM's copy at /doc/<token>. The pack's plan name and
 * "valid until" are not sent to the CRM, so the invoice number, what it is for and the
 * balance stand in for them.
 *
 * Meta's rules the wording keeps to: no value at the very start or end, no two values
 * side by side, values without line breaks.
 */
import { PRODUCTS } from '@/lib/products/catalog'

export const TEMPLATE_GROUPS = [
  { id: 'billing', label: 'Billing',       hint: 'Quotations, invoices, reminders and receipts to clients' },
  { id: 'portal',  label: 'Client portal', hint: 'Activating a new client’s portal' },
  { id: 'team',    label: 'Team & partners', hint: 'Onboarding, new accounts, approvals and missing details for staff, freelancers and agencies' },
  { id: 'products', label: 'Envo & NCOM',  hint: 'Bills and payments of customers who pay inside Envo or NCOM' },
  { id: 'greetings', label: 'Greetings',   hint: 'Sent to everyone at once, with a picture' },
]

const BANK = '{{BANK}}'
const COMPANY = '{{COMPANY}}'

// The invoice's Enfinito Pay link (/pay/<token>, lib/paymentLinks.js): it charges what is
// still due, and the invoice is credited with exactly that. PayStation may add its own fee
// on top at checkout; the customer pays it, the invoice and the books never count it.
const PAY_ONLINE = 'Tap *Pay Online* below to pay now with bKash, Nagad, Rocket or card. The payment gateway may add a small processing fee.'
const PAY_BUTTON = Object.freeze({ text: 'Pay Online', path: '/pay/{{1}}' })

export const TEMPLATES = {
  // ── Billing (enf_svc_*) ──────────────────────────────────────────────────
  quotation: {
    group: 'billing', suffix: 'svc_quotation', kind: 'QUOTATION',
    label: 'Quotation',
    when:  'Send quotation, or on its own when a quotation is marked sent',
    body:  'Dear {{1}},\n\nYour quotation for *{{2}}* is ready.\n\n*Quotation no:* {{3}}\n*Amount:* {{4}}\n*Valid until:* {{5}}\n\nTap *View Quotation* below to view or download it. Reply to this message if you have any questions.',
    vars:  ['Client name', 'Service or project', 'Quotation number', 'Amount', 'Valid until'],
    example: ['Rahim Uddin', 'Network installation, Phase 1', 'QT00042', '৳ 45,000', '15 Dec 2026'],
    button: { text: 'View Quotation', path: '/doc/{{1}}' },
  },
  invoice: {
    group: 'billing', suffix: 'svc_invoice', kind: 'INVOICE',
    label: 'Invoice',
    when:  'Send invoice, or on its own when an invoice is issued',
    body:  `Dear {{1}},\n\nYour invoice for *{{2}}* is ready.\n\n*Invoice no:* {{3}}\n*Amount:* {{4}}\n*Due date:* {{5}}\n\n${PAY_ONLINE}\n\nOr transfer the amount to our bank account:\n\n${BANK}\n\nUse the invoice number as the payment reference, and reply to this message with the transfer slip once done.`,
    vars:  ['Client name', 'Service or project', 'Invoice number', 'Amount', 'Due date'],
    example: ['Rahim Uddin', 'Network installation, Phase 1', 'INV-2026-0142', '৳ 45,000', '05 Nov 2026'],
    button: { text: 'View Invoice', path: '/doc/{{1}}' },
    payButton: PAY_BUTTON,
    needsBank: true,
  },
  payment_details: {
    group: 'billing', suffix: 'svc_payment_details', kind: 'PAYMENT_DETAILS',
    label: 'Payment details',
    when:  'Send payment details (also the payment link’s WhatsApp button)',
    body:  `Dear {{1}},\n\nHere are our payment details for invoice *{{2}}*.\n\n*Amount due:* {{3}}\n\n${PAY_ONLINE}\n\nOr transfer the amount to our bank account:\n\n${BANK}\n\nUse the invoice number as the payment reference, and reply to this message with the transfer slip once done.`,
    vars:  ['Client name', 'Invoice number', 'Amount due'],
    example: ['Rahim Uddin', 'INV-2026-0142', '৳ 45,000'],
    button: { text: 'View Invoice', path: '/doc/{{1}}' },
    payButton: PAY_BUTTON,
    needsBank: true,
  },
  reminder: {
    group: 'billing', suffix: 'svc_reminder', kind: 'DUE_REMINDER',
    label: 'Due reminder',
    when:  'Days before the due date (automatic), or Send reminder',
    body:  `Hi {{1}},\n\nThis is a friendly reminder that invoice *{{2}}* of *{{3}}* for {{4}} is due on *{{5}}*.\n\n${PAY_ONLINE}\n\nOr transfer the amount to our bank account:\n\n${BANK}\n\nIf you have already paid, please reply with the transfer slip so we can update our records.`,
    vars:  ['Client name', 'Invoice number', 'Amount due', 'Service or project', 'Due date'],
    example: ['Rahim Uddin', 'INV-2026-0142', '৳ 45,000', 'Network installation, Phase 1', '05 Nov 2026'],
    button: { text: 'View Invoice', path: '/doc/{{1}}' },
    payButton: PAY_BUTTON,
    needsBank: true,
  },
  overdue: {
    group: 'billing', suffix: 'svc_overdue', kind: 'OVERDUE_REMINDER',
    label: 'Overdue reminder',
    when:  'The day after the due date, then every few days while unpaid (automatic), or Send reminder',
    body:  `Dear {{1}},\n\nInvoice *{{2}}* of *{{3}}* for {{4}} was due on {{5}} and is still unpaid.\n\nPlease pay at your earliest convenience. ${PAY_ONLINE}\n\nOr transfer the amount to our bank account:\n\n${BANK}\n\nAlready paid? Reply with the transfer slip and we will verify it.`,
    vars:  ['Client name', 'Invoice number', 'Amount due', 'Service or project', 'Due date'],
    example: ['Rahim Uddin', 'INV-2026-0142', '৳ 45,000', 'Network installation, Phase 1', '05 Nov 2026'],
    button: { text: 'View Invoice', path: '/doc/{{1}}' },
    payButton: PAY_BUTTON,
    needsBank: true,
  },
  slip_received: {
    group: 'billing', suffix: 'svc_slip_received', kind: 'SLIP_RECEIVED',
    label: 'Slip received',
    when:  'Staff: the client shared a transfer slip, before accounts check it',
    body:  'Hello {{1}},\n\nWe have received your payment slip for invoice *{{2}}*. Thank you!\n\nOur accounts team will verify the transfer and confirm within 1 working day.',
    vars:  ['Client name', 'Invoice number'],
    example: ['Rahim Uddin', 'INV-2026-0142'],
    button: null,
  },
  payment_received: {
    group: 'billing', suffix: 'svc_payment_received', kind: 'PAYMENT_RECEIVED',
    label: 'Bank transfer verified',
    when:  'A bank transfer is confirmed (automatic)',
    body:  `Dear {{1}},\n\nYour bank transfer has been verified. ✅\n\n*Invoice no:* {{2}}\n*Amount received:* {{3}}\n*Date:* {{4}}\n*Remaining balance:* {{5}}\n\nThank you for working with ${COMPANY}. We truly value your trust.`,
    vars:  ['Client name', 'Invoice number', 'Amount received', 'Payment date', 'Remaining balance'],
    example: ['Rahim Uddin', 'INV-2026-0142', '৳ 45,000', '03 Nov 2026', '৳ 0'],
    button: { text: 'View Receipt', path: '/doc/{{1}}' },
  },
  payment_confirmed: {
    group: 'billing', suffix: 'svc_payment_confirmed', kind: 'PAYMENT_CONFIRMED',
    label: 'Payment received',
    when:  'A cash, cheque, mobile wallet or card payment is confirmed (automatic)',
    body:  `Dear {{1}},\n\nWe have received your payment. ✅\n\n*Invoice no:* {{2}}\n*Amount received:* {{3}}\n*Payment method:* {{4}}\n*Date:* {{5}}\n*Remaining balance:* {{6}}\n\nThank you for working with ${COMPANY}. We truly value your trust.`,
    vars:  ['Client name', 'Invoice number', 'Amount received', 'Payment method', 'Payment date', 'Remaining balance'],
    example: ['Rahim Uddin', 'INV-2026-0142', '৳ 45,000', 'Cash', '03 Nov 2026', '৳ 0'],
    button: { text: 'View Receipt', path: '/doc/{{1}}' },
  },
  payment_success: {
    group: 'billing', suffix: 'svc_payment_success', kind: 'PAYMENT_SUCCESS',
    label: 'Online payment',
    when:  'The client paid online with Enfinito Pay (automatic)',
    body:  `Hello {{1}},\n\nYour payment was successful. ✅\n\n*Invoice no:* {{2}}\n*Amount:* {{3}}\n*Transaction ID:* {{4}}\n*Remaining balance:* {{5}}\n\nThank you for working with ${COMPANY}. We truly value your trust.`,
    vars:  ['Client name', 'Invoice number', 'Amount paid', 'Transaction ID', 'Remaining balance'],
    example: ['Rahim Uddin', 'INV-2026-0142', '৳ 45,000', 'TXN8842157', '৳ 0'],
    button: { text: 'View Receipt', path: '/doc/{{1}}' },
  },
  invoice_paid: {
    group: 'billing', suffix: 'svc_invoice_paid', kind: 'INVOICE_PAID',
    label: 'Paid invoice',
    when:  'The last payment lands (automatic), or Send paid invoice',
    body:  'Dear {{1}},\n\nInvoice *{{2}}* for *{{3}}* is now fully paid. ✅\n\n*Total paid:* {{4}}\n*Paid on:* {{5}}\n\nTap *View Invoice* below to view or download the paid invoice for your records.',
    vars:  ['Client name', 'Invoice number', 'Service or project', 'Total paid', 'Paid on'],
    example: ['Rahim Uddin', 'INV-2026-0142', 'Network installation, Phase 1', '৳ 45,000', '03 Nov 2026'],
    button: { text: 'View Invoice', path: '/doc/{{1}}' },
  },

  // ── Client portal (enf_portal_*) ─────────────────────────────────────────
  portal_invite: {
    group: 'portal', suffix: 'portal_invite', kind: 'PORTAL_INVITE',
    label: 'Portal invite',
    when:  'A new client (or a new person on a client) is added: their one-time activation link',
    // The pack's "verify your account and set your password" made Meta reject it as
    // INCORRECT_CATEGORY (account verification reads as authentication, not utility).
    body:  `Hello {{1}},\n\nWelcome to ${COMPANY}! Your client portal for *{{2}}* has been created.\n\nTap *Activate Portal* below to set up your access. This link is personal to you, so please do not share it with anyone.\n\nThe link will expire in 7 days.`,
    vars:  ['Client name', 'Company or project name'],
    example: ['Rahim Uddin', 'Rahim Traders'],
    button: { text: 'Activate Portal', path: '/activate/{{1}}' },
  },
  portal_activated: {
    group: 'portal', suffix: 'portal_activated', kind: 'PORTAL_ACTIVATED',
    label: 'Portal active',
    when:  'The client saved their password for the first time',
    body:  `Hello {{1}},\n\nYour ${COMPANY} client portal is now active. ✅\n\nFrom now on, you will find all your project details and updates in the portal. Tap *Go to Portal* below to log in anytime with the password you just set.\n\nThank you for choosing ${COMPANY}.`,
    vars:  ['Client name'],
    example: ['Rahim Uddin'],
    button: { text: 'Go to Portal', path: '/login' },
  },

  // ── Team & partners (enf_staff_*, enf_profile_*, enf_partner_*) ──────────
  staff_onboarding: {
    group: 'team', suffix: 'staff_onboarding', kind: 'STAFF_ONBOARDING',
    label: 'Onboarding invite',
    when:  'HR sends a new hire the onboarding form',
    body:  `Hello {{1}},\n\nWelcome to ${COMPANY}! Please complete your onboarding form before *{{2}}*.\n\nTap *Start Onboarding* below to fill in your details and upload your documents. This link is personal to you, so please do not share it with anyone.`,
    vars:  ['Name', 'Deadline'],
    example: ['Karim Hasan', '05 Dec 2026'],
    button: { text: 'Start Onboarding', path: '/onboarding/{{1}}' },
  },
  staff_account: {
    group: 'team', suffix: 'staff_account', kind: 'STAFF_ACCOUNT',
    label: 'New staff account',
    when:  'An employee account is created (the password goes by email only)',
    // No word about logging in or passwords: Meta rejected that wording as INCORRECT_CATEGORY.
    body:  `Hello {{1}},\n\nWelcome to ${COMPANY}! Your staff account has been created for *{{2}}*. ✅\n\nWe have emailed you everything you need to get started. Tap *Open Portal* below once you have it.`,
    vars:  ['Name', 'Login email'],
    example: ['Karim Hasan', 'karim@enfinito.com'],
    button: { text: 'Open Portal', path: '/login' },
  },
  staff_profile_review: {
    group: 'team', suffix: 'staff_profile_review', kind: 'PROFILE_REVIEW',
    label: 'Profile to review',
    when:  'To HR: a new hire completed their profile',
    body:  'Hello,\n\n*{{1}}* ({{2}}) has completed their onboarding profile and is waiting for your review.\n\nTap *Review Profile* below to check the details and approve them.',
    vars:  ['Employee name', 'Employee email'],
    example: ['Karim Hasan', 'karim@enfinito.com'],
    button: { text: 'Review Profile', path: '/admin/employees/{{1}}' },
  },
  profile_approved: {
    group: 'team', suffix: 'profile_approved', kind: 'PROFILE_APPROVED',
    label: 'Profile approved',
    when:  'An employee’s profile or a freelancer’s / agency’s verification is approved',
    body:  `Hello {{1}},\n\nYour profile has been reviewed and approved. ✅\n\nYou now have full access to your ${COMPANY} account. Tap *Open Dashboard* below to get started.`,
    vars:  ['Name'],
    example: ['Karim Hasan'],
    button: { text: 'Open Dashboard', path: '/{{1}}' },
  },
  partner_invite: {
    group: 'team', suffix: 'partner_invite', kind: 'PARTNER_INVITE',
    label: 'Partner invite',
    when:  'A freelancer or agency is added: their link to set a password',
    body:  `Hello {{1}},\n\nYou have been added to ${COMPANY} as a *{{2}}*.\n\nTap *Set Up Account* below to set your password and complete your profile. This link is personal to you, so please do not share it with anyone.`,
    vars:  ['Name', 'Freelancer or Agency Partner'],
    example: ['Nadia Islam', 'Freelancer'],
    button: { text: 'Set Up Account', path: '/freelancer/invite/{{1}}' },
  },
  // Both open /my-details/<token> (lib/details). They name what is missing in general
  // words and tell people not to answer with numbers: Meta refuses templates that ask
  // for account or ID numbers in the chat.
  details_request: {
    group: 'team', suffix: 'details_request', kind: 'DETAILS_REQUEST',
    label: 'Missing details',
    when:  'Staff: People → Missing details, for an employee, freelancer or agency whose details are incomplete',
    body:  `Hello {{1}},\n\nSome details are missing from your ${COMPANY} {{2}} record. We need them to keep your record complete and pay you on time.\n\n*Missing:* {{3}}\n\nTap *Add My Details* below to fill them in. This link is personal to you and works until *{{4}}*, so please do not share it with anyone.\n\nFor your safety, please do not send account or ID numbers in this chat.`,
    vars:  ['Name', 'employee, freelancer or agency', 'What is missing', 'Link works until'],
    example: ['Nadia Islam', 'freelancer', 'payment details, address', '05 Dec 2026'],
    button: { text: 'Add My Details', path: '/my-details/{{1}}' },
  },
  details_update: {
    group: 'team', suffix: 'details_update', kind: 'DETAILS_UPDATE',
    label: 'Check your details',
    when:  'Staff: People → Missing details, for someone who already filled in everything, so they can update it',
    body:  `Hello {{1}},\n\nPlease check that the details on your ${COMPANY} {{2}} record are still correct, including where we send your payments.\n\nTap *Check My Details* below to see what we have and change anything that is out of date. This link is personal to you and works until *{{3}}*, so please do not share it with anyone.\n\nFor your safety, please do not send account or ID numbers in this chat.`,
    vars:  ['Name', 'employee, freelancer or agency', 'Link works until'],
    example: ['Nadia Islam', 'freelancer', '05 Dec 2026'],
    button: { text: 'Check My Details', path: '/my-details/{{1}}' },
  },

  // ── Greetings (lib/whatsapp/newYear.js) ──────────────────────────────────
  // Marketing, not utility: Meta refuses a greeting as utility. The year is a value and the
  // picture is chosen at sending time, so the same approved template serves every year.
  new_year: {
    group: 'greetings', suffix: 'new_year', kind: 'NEW_YEAR', category: 'MARKETING',
    label: 'New Year greeting',
    when:  'Super Admin: System → New Year message, to customers, leads, employees and freelancers',
    header: { type: 'IMAGE', sample: 'public/whatsapp/new-year-2027.png' },
    body:  `Hello {{1}},\n\nHappy New Year {{2}}! 🎉\n\nThank you for being part of our journey. From all of us at ${COMPANY}, we wish you and your family good health, happiness and success in the year ahead.\n\nWe look forward to working with you in the new year.\n\nWarm regards,\nTeam ${COMPANY}`,
    vars:  ['Name', 'New year'],
    example: ['Rahim Uddin', '2027'],
    button: null,
  },

  // ── Envo & NCOM (envo_payment_*, ncom_payment_*) ─────────────────────────
  ...productTemplates('envo'),
  ...productTemplates('ncom'),
}

/**
 * One product's three: the bill, the reminder before its due date, and each payment.
 * kind ENVO_BILL / ENVO_BILL_REMINDER / ENVO_PAYMENT (NCOM_…).
 */
function productTemplates(key) {
  const P = PRODUCTS[key]
  const L = P.label
  const K = P.productId
  const view = { text: 'View Invoice', path: '/doc/{{1}}' }
  const pay = P.billPayUrl
    ? { text: 'Pay Now', url: P.billPayUrl, sample: '128' }
    : { text: 'Pay Now', url: P.billingUrl }
  return {
    [`${key}_payment_due`]: {
      group: 'products', product: key, brand: key, suffix: 'payment_due', kind: `${K}_BILL`,
      label: `${L} bill`,
      when:  `An unpaid ${L} bill arrives (sent after 30 minutes, so a customer paying at once gets none), or Send bill`,
      body:  `Hello {{1}},\n\nYour ${L} bill *{{2}}* for *{{3}}* is ready.\n\n*Amount due:* {{4}}\n*Due date:* {{5}}\n\nTap *Pay Now* below to pay it in your ${L} account with bKash, Nagad, Rocket or card. *View Invoice* shows the invoice.`,
      vars:  ['Client name', 'Invoice number', 'What it is for', 'Amount due', 'Due date'],
      example: ['Rahim Uddin', `${K === 'ENVO' ? 'ENV' : 'NCM'}2611E024`, `${L} Standard plan`, '৳ 2,500', '01 Dec 2026'],
      button: view,
      payButton: pay,
    },
    [`${key}_payment_reminder`]: {
      group: 'products', product: key, brand: key, suffix: 'payment_reminder', kind: `${K}_BILL_REMINDER`,
      label: `${L} bill reminder`,
      when:  `Days before an unpaid ${L} bill's due date (automatic, as set for due reminders), or Send reminder`,
      body:  `Hi {{1}},\n\nA quick reminder: your ${L} bill *{{2}}* of *{{3}}* is due on *{{4}}*.\n\nTap *Pay Now* below to ${P.keepRunning}. If you have already paid, please ignore this message.`,
      vars:  ['Client name', 'Invoice number', 'Amount due', 'Due date'],
      example: ['Rahim Uddin', `${K === 'ENVO' ? 'ENV' : 'NCM'}2611E024`, '৳ 2,500', '01 Dec 2026'],
      button: view,
      payButton: pay,
    },
    [`${key}_payment_success`]: {
      group: 'products', product: key, brand: key, suffix: 'payment_success', kind: `${K}_PAYMENT`,
      label: `${L} payment`,
      when:  `Each payment on a ${L} bill reaches the CRM (automatic)`,
      body:  `Hello {{1}},\n\nYour payment was successful. ✅\n\n*Invoice no:* {{2}}\n*Amount:* {{3}}\n*Transaction ID:* {{4}}\n*Remaining balance:* {{5}}\n\n${P.thanks}`,
      vars:  ['Client name', 'Invoice number', 'Amount paid', 'Transaction ID', 'Remaining balance'],
      example: ['Rahim Uddin', `${K === 'ENVO' ? 'ENV' : 'NCM'}2611E024`, '৳ 2,500', 'TXN8842157', '৳ 0'],
      button: { text: 'View Receipt', path: '/doc/{{1}}' },
    },
  }
}

export const TEMPLATE_KEYS = Object.keys(TEMPLATES)

export const KIND_TO_KEY = Object.fromEntries(TEMPLATE_KEYS.map(k => [TEMPLATES[k].kind, k]))

export const KIND_LABELS = {
  ...Object.fromEntries(TEMPLATE_KEYS.map(k => [TEMPLATES[k].kind, TEMPLATES[k].label])),
  TEST: 'Test message',
  INBOUND: 'Reply',
}

/** The pack's brand prefix: enf_svc_invoice, enf_portal_invite, enf_staff_account… */
export const DEFAULT_PREFIX = 'enf'

export function templateName(prefix, key) {
  const t = TEMPLATES[key]
  const p = prefix || DEFAULT_PREFIX
  // Envo / NCOM keep the pack's names (envo_payment_due…); another prefix (a demo) goes in front.
  if (t.brand) return p === DEFAULT_PREFIX ? `${t.brand}_${t.suffix}` : `${p}_${t.brand}_${t.suffix}`
  return `${p}_${t.suffix}`
}

/** A button's address: <base>/doc/{{1}}, <base>/login… */
export function buttonUrl(key, baseUrl) {
  const b = TEMPLATES[key].button
  return b ? `${String(baseUrl).replace(/\/+$/, '')}${b.path}` : null
}

/** The second button's address (Pay Online: <base>/pay/{{1}}; Envo / NCOM: their billing), or null. */
export function payButtonUrl(key, baseUrl) {
  const b = TEMPLATES[key].payButton
  if (!b) return null
  return b.url ?? `${String(baseUrl).replace(/\/+$/, '')}${b.path}`
}

/** True when the second button's address ends with a value the message fills in. */
export function hasDynamicPayButton(key) {
  const b = TEMPLATES[key].payButton
  return !!b && (b.url ?? b.path).includes('{{1}}')
}

/** True when the button's address ends with a value the message fills in. */
export function hasDynamicButton(key) {
  return !!TEMPLATES[key].button?.path.includes('{{1}}')
}

const SAMPLE_SUFFIX = {
  '/doc/{{1}}': 'Q2hhbmdlTWVJbkNSTTEyMzQ1Njc4OTBhYmNk',
  '/activate/{{1}}': 'a8f3k2q97m4c1d0e5b6a7f8e9d0c1b2a3f4e5d6c7b8a9f0e1d2c3b4a5f6e7d8c9',
  '/onboarding/{{1}}': '3f9c2a7b8e1d4f6a0b5c9d2e7f1a4b8c3d6e9f0a2b5c8d',
  '/admin/employees/{{1}}': '6b09e3a9adad5f838584ffbd',
  '/{{1}}': 'admin',
  '/freelancer/invite/{{1}}': '9d8c7b6a5f4e3d2c1b0a9f8e7d6c5b4a',
  '/my-details/{{1}}': 'Vb7nM2kR9tY4wE1qZ6xC3aS8dF5gH0jL-pO_uI2yT7r',
  '/pay/{{1}}': 'Xk3vQ9mT2pL7wR4nB8cF1hJ6sD0gY5aZ-uE_iO3tK2q',
}

/**
 * The body as submitted: the payment-details lines and the company name filled in.
 * @param {object} ctx  { bankBlock, companyName }
 */
export function templateBody(key, ctx = {}) {
  return TEMPLATES[key].body
    .replace(BANK, ctx.bankBlock || '*Bank:* —')
    .replaceAll(COMPANY, ctx.companyName || 'Enfinito')
}

/**
 * What Meta's POST /<WABA>/message_templates receives for one template.
 * @param {object} ctx  { prefix, language, baseUrl, bankBlock, companyName }
 * @param {string|null} headerHandle  the uploaded sample of an image header (graph.js uploadTemplateSample)
 */
export function templateDefinition(key, ctx, { headerHandle = null } = {}) {
  const t = TEMPLATES[key]
  const components = []
  if (t.header) components.push({ type: 'HEADER', format: t.header.type, ...(headerHandle ? { example: { header_handle: [headerHandle] } } : {}) })
  components.push({ type: 'BODY', text: templateBody(key, ctx), example: { body_text: [t.example] } })
  const urlButton = (b, url) => ({
    type: 'URL', text: b.text, url,
    ...(url.includes('{{1}}') ? { example: [url.replace('{{1}}', b.sample ?? SAMPLE_SUFFIX[b.path] ?? 'sample')] } : {}),
  })
  const buttons = [
    t.button && urlButton(t.button, buttonUrl(key, ctx.baseUrl)),
    t.payButton && urlButton(t.payButton, payButtonUrl(key, ctx.baseUrl)),
  ].filter(Boolean)
  if (buttons.length) components.push({ type: 'BUTTONS', buttons })
  return { name: templateName(ctx.prefix, key), language: ctx.language, category: t.category ?? 'UTILITY', components }
}

/** Fill {{1}}, {{2}}, … with the values — what the person reads. */
export function renderBody(body, params = []) {
  return String(body).replace(/\{\{(\d+)\}\}/g, (m, n) => (params[Number(n) - 1] ?? m))
}

/**
 * A value as WhatsApp accepts it: no line breaks or tabs, no runs of 4+ spaces,
 * never empty, not too long.
 */
export function cleanParam(v, max = 250) {
  const s = String(v ?? '').replace(/[\r\n\t]+/g, ' ').replace(/ {4,}/g, '   ').trim()
  if (!s) return '—'
  return s.length > max ? `${s.slice(0, max - 1)}…` : s
}

/**
 * How a template on the WhatsApp Business account compares with the CRM's version:
 * status MISSING · APPROVED · PENDING · REJECTED · PAUSED · DISABLED · … (Meta's),
 * plus `differs` when its text or button is not what the CRM would submit now
 * (e.g. the bank account changed).
 */
export function compareTemplate(remote, def) {
  if (!remote) return { status: 'MISSING', differs: false }
  const comp = (list, type) => (list ?? []).find(c => String(c.type).toUpperCase() === type)
  const body = comp(remote.components, 'BODY')
  const url = comp(remote.components, 'BUTTONS')?.buttons?.[0]?.url ?? null
  const wantBody = comp(def.components, 'BODY')?.text ?? ''
  // Every button, text and address, in order (Pay Online is the second).
  const buttonsOf = (c) => JSON.stringify((comp(c, 'BUTTONS')?.buttons ?? []).map(b => [b.text ?? null, b.url ?? null]))
  return {
    id:       remote.id ?? null,
    status:   String(remote.status ?? 'UNKNOWN').toUpperCase(),
    category: remote.category ?? null,
    reason:   remote.rejected_reason && remote.rejected_reason !== 'NONE' ? remote.rejected_reason : null,
    quality:  remote.quality_score?.score ?? null,
    differs:  (body?.text ?? '') !== wantBody || buttonsOf(remote.components) !== buttonsOf(def.components),
    url,
  }
}

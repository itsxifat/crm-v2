/**
 * lib/whatsapp/accounts.js — SERVER-ONLY. Account messages on WhatsApp, through Meta's
 * Cloud API like the billing ones (lib/whatsapp/billing.js):
 *
 *   client portal   enf_portal_invite (the activation link), enf_portal_activated
 *   team            enf_staff_onboarding (onboarding form), enf_staff_account (new login),
 *                   enf_staff_profile_review (to HR), enf_profile_approved
 *   partners        enf_partner_invite (freelancer / agency: set-password link)
 *   details         enf_details_request, enf_details_update (all three kinds: the link
 *                   to fill in or check their details, sent by staff: lib/details)
 *
 * No message carries a password (template pack, Part 1): people set their own through
 * the link, and an employee's first password goes by email only.
 *
 * Every sender but the details one is fire-and-forget: it never throws and never holds up the request that
 * triggered it. Nothing is sent while WhatsApp is off or the group is switched off
 * (Configuration → WhatsApp → Automatic messages); a template Meta has not approved yet
 * leaves a "Not sent" row in the message log.
 */
import { getWhatsAppSettings, whatsAppReady } from './settings'
import { createAndSend, recordSkipped, templateProblem } from './outbox'
import { KIND_TO_KEY, cleanParam } from './templates'
import { toWhatsAppNumber, pickWhatsAppNumber } from './phone'

const fmtDay = (d) => new Date(d).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'Asia/Dhaka' })

/**
 * @param {string|string[]} p.to  a number, or several (the first mobile wins)
 * @param {'clientPortal'|'team'} p.group  the switch in Automatic messages
 */
async function sendAccountMessage({ kind, group, to, toName = null, params, button = null, clientId = null, aboutUserId = null }) {
  try {
    const settings = await getWhatsAppSettings()
    if (!whatsAppReady(settings) || settings.auto?.[group] === false) return null
    const number = Array.isArray(to) ? pickWhatsAppNumber(to.filter(Boolean)) : toWhatsAppNumber(to)
    if (!number) return null
    const key = KIND_TO_KEY[kind]
    const problem = await templateProblem(settings, key)
    if (problem) {
      await recordSkipped({ kind, key, to: number, toName, reason: `Not sent: ${problem}`, clientId, aboutUserId, settings })
      return null
    }
    const { row } = await createAndSend({ kind, key, to: number, toName, params, button, clientId, aboutUserId, trigger: 'AUTO', settings })
    return row
  } catch (err) {
    console.error(`[whatsapp] ${kind} failed:`, err?.message || err)
    return null
  }
}

const name = (n) => cleanParam(n || 'there', 60)

// ── Client portal ────────────────────────────────────────────────────────

/** enf_portal_invite: a new client person's one-time activation link (/activate/<token>). */
export function sendPortalInviteWhatsApp({ to, name: who, company, token, userId = null, clientId = null }) {
  if (!token) return Promise.resolve(null)
  return sendAccountMessage({
    kind: 'PORTAL_INVITE', group: 'clientPortal', to, toName: who,
    params: [name(who), cleanParam(company || 'your company', 80)],
    button: token, clientId, aboutUserId: userId,
  })
}

/** enf_portal_activated: the client saved their password for the first time. */
export function sendPortalActivatedWhatsApp({ to, name: who, userId = null }) {
  return sendAccountMessage({ kind: 'PORTAL_ACTIVATED', group: 'clientPortal', to, toName: who, params: [name(who)], aboutUserId: userId })
}

// ── Team ─────────────────────────────────────────────────────────────────

/** enf_staff_onboarding: HR's onboarding form link (/onboarding/<token>) for a new hire. */
export function sendOnboardingWhatsApp({ to, name: who, token, expiresAt }) {
  if (!token) return Promise.resolve(null)
  return sendAccountMessage({
    kind: 'STAFF_ONBOARDING', group: 'team', to, toName: who,
    params: [name(who), expiresAt ? fmtDay(expiresAt) : 'the deadline'],
    button: token,
  })
}

/** enf_staff_account: an employee account was created. The password goes by email only. */
export function sendStaffAccountWhatsApp({ to, name: who, email, userId = null }) {
  return sendAccountMessage({
    kind: 'STAFF_ACCOUNT', group: 'team', to, toName: who,
    params: [name(who), cleanParam(email || 'your work email', 120)],
    aboutUserId: userId,
  })
}

/** enf_staff_profile_review: to HR, a new hire completed their profile (/admin/employees/<id>). */
export function sendProfileReviewWhatsApp({ to, hrName = null, employeeName, employeeEmail, employeeId, userId = null }) {
  return sendAccountMessage({
    kind: 'PROFILE_REVIEW', group: 'team', to, toName: hrName,
    params: [cleanParam(employeeName || 'A new employee', 80), cleanParam(employeeEmail || 'no email', 120)],
    button: String(employeeId), aboutUserId: userId,
  })
}

/** enf_profile_approved: an employee's profile, or a freelancer's / agency's verification. */
export function sendProfileApprovedWhatsApp({ to, name: who, area = 'admin', userId = null }) {
  return sendAccountMessage({
    kind: 'PROFILE_APPROVED', group: 'team', to, toName: who,
    params: [name(who)], button: area === 'freelancer' ? 'freelancer' : 'admin', aboutUserId: userId,
  })
}

// ── Partners ─────────────────────────────────────────────────────────────

/** enf_partner_invite: a freelancer's / agency's link to set a password (/freelancer/invite/<token>). */
export function sendPartnerInviteWhatsApp({ to, name: who, type = 'FREELANCER', token, userId = null }) {
  if (!token) return Promise.resolve(null)
  return sendAccountMessage({
    kind: 'PARTNER_INVITE', group: 'team', to, toName: who,
    params: [name(who), type === 'AGENCY' ? 'Agency Partner' : 'Freelancer'],
    button: token, aboutUserId: userId,
  })
}

// ── Details (staff press Send) ───────────────────────────────────────────

/** Why a details message cannot go out now, or null. */
export async function detailsWhatsAppProblem(kind) {
  const settings = await getWhatsAppSettings()
  if (!whatsAppReady(settings)) return 'WhatsApp is not set up. A Super Admin connects it in Configuration → WhatsApp.'
  return templateProblem(settings, KIND_TO_KEY[kind])
}

/**
 * enf_details_request (something is missing) / enf_details_update (check what we have):
 * the person's /my-details/<token> link. Returns the message row; its status is FAILED
 * with Meta's reason when WhatsApp did not take it.
 */
export async function sendDetailsWhatsApp({ kind, to, name: who, relation, missing, token, expiresAt, userId, staffId = null, sendNow = true }) {
  const until = fmtDay(expiresAt)
  const { row } = await createAndSend({
    kind, key: KIND_TO_KEY[kind], to, toName: who,
    params: kind === 'DETAILS_REQUEST' ? [name(who), relation, cleanParam(missing), until] : [name(who), relation, until],
    button: token, aboutUserId: userId, trigger: 'MANUAL', userId: staffId, sendNow,
  })
  return row
}

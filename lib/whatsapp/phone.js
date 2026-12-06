/**
 * lib/whatsapp/phone.js — phone numbers as WhatsApp wants them: international
 * digits without '+'. Bangladeshi mobiles are written many ways (01712…, 8801712…,
 * +880 1712…, 1712…); all become 8801712….
 *
 * PURE module.
 */

const BD_MOBILE = /^8801[3-9]\d{8}$/

/** International digits, or null when it cannot be a phone number. */
export function toWhatsAppNumber(phone) {
  let digits = String(phone ?? '').replace(/\D/g, '')
  if (!digits) return null
  if (digits.startsWith('00')) digits = digits.slice(2)
  if (/^01[3-9]\d{8}$/.test(digits)) return `88${digits}`
  if (/^1[3-9]\d{8}$/.test(digits)) return `880${digits}`
  if (/^8801[3-9]\d{8}$/.test(digits)) return digits
  // A local number with its trunk 0 (a Dhaka landline, 02…): Bangladesh's code.
  if (/^0[1-9]\d{6,10}$/.test(digits)) return `880${digits.slice(1)}`
  // Other countries: 8–15 digits with the country code (E.164).
  return digits.length >= 8 && digits.length <= 15 ? digits : null
}

/** True for a Bangladeshi mobile (the number most likely to have WhatsApp). */
export function isMobile(intl) {
  return BD_MOBILE.test(String(intl ?? ''))
}

/**
 * The best number to message among several (contact person's phone, company phone…):
 * the first mobile, else the first that is a phone number at all.
 */
export function pickWhatsAppNumber(candidates = []) {
  const nums = candidates.map(toWhatsAppNumber).filter(Boolean)
  return nums.find(isMobile) ?? nums[0] ?? null
}

/** +880 1712-345678 style, for showing a number back. */
export function displayNumber(intl) {
  const s = String(intl ?? '')
  if (BD_MOBILE.test(s)) return `+880 ${s.slice(3, 7)}-${s.slice(7)}`
  return s ? `+${s}` : ''
}

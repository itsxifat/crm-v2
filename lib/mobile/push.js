/**
 * lib/mobile/push.js — puts a notification on people's phones.
 *
 * lib/createNotification.js calls pushToUsers() for every notification the CRM creates, so
 * nothing else has to know about phones. Best effort: a push never fails the action that
 * caused it, and with push not set up this does nothing.
 */
import connectDB from '@/lib/mongodb'
import { MobileDevice, PushPreference } from '@/models'
import { getPushSettings } from '@/lib/integrations/settings'
import { DHAKA_OFFSET_MS } from '@/lib/dhakaTime'
import { categoryOf, inQuietHours } from './categories'
import { parseServiceAccount, sendToToken } from './fcm'

const CONCURRENCY = 20

/** The Firebase account to send with, or null when push is off or not set up. */
export async function pushAccount() {
  const s = await getPushSettings()
  if (!s.enabled || !s.serviceAccount) return null
  return parseServiceAccount(s.serviceAccount).account ?? null
}

async function deliver(account, device, message) {
  let r = await sendToToken(account, device.pushToken, message)
  if (!r.ok && r.retry) {
    await new Promise(done => setTimeout(done, 1500))
    r = await sendToToken(account, device.pushToken, message)
  }
  if (r.ok) await MobileDevice.updateOne({ _id: device._id }, { $set: { lastPushAt: new Date() } })
  // Only forget the token we tried: the phone may have registered a new one meanwhile.
  else if (r.gone) await MobileDevice.updateOne({ _id: device._id, pushToken: device.pushToken }, { $set: { pushToken: null } })
  else console.error('[push]', r.error)
  return r.ok
}

/** The channel a notification goes to and whether it stays silent; null when turned off. */
export function howToShow(type, pref) {
  const channel = categoryOf(type)
  if (pref?.muted?.includes(channel)) return null
  const nowMin = Math.floor(((Date.now() + DHAKA_OFFSET_MS) % 86_400_000) / 60_000)
  return { channel, silent: !!pref?.quietEnabled && inQuietHours(nowMin, pref.quietFrom, pref.quietTo) }
}

/**
 * @param {Array<{ userId, title, message, type, link?, notificationId? }>} items
 * @returns {Promise<{ delivered: number, failed: number, skipped: string|null }>}
 */
export async function pushItems(items) {
  const out = { delivered: 0, failed: 0, skipped: null }
  if (!items?.length) return out
  const account = await pushAccount()
  if (!account) return { ...out, skipped: 'NOT_CONFIGURED' }
  await connectDB()

  const userIds = [...new Set(items.map(i => String(i.userId)))]
  const [devices, prefs] = await Promise.all([
    MobileDevice.find({ userId: { $in: userIds }, revokedAt: null, expiresAt: { $gt: new Date() }, pushToken: { $type: 'string' } })
      .select('userId pushToken').lean(),
    PushPreference.find({ userId: { $in: userIds } }).lean(),
  ])
  const devicesOf = Map.groupBy(devices, d => String(d.userId))
  const prefOf    = new Map(prefs.map(p => [String(p.userId), p]))

  const jobs = []
  for (const item of items) {
    const mine = devicesOf.get(String(item.userId))
    if (!mine) continue
    const how = howToShow(item.type, prefOf.get(String(item.userId)))
    if (!how) continue
    const message = {
      title: item.title, body: item.message, ...how,
      data: { link: item.link ?? null, type: item.type, notificationId: item.notificationId ? String(item.notificationId) : null },
    }
    for (const d of mine) jobs.push([d, message])
  }
  for (let i = 0; i < jobs.length; i += CONCURRENCY) {
    const done = await Promise.all(jobs.slice(i, i + CONCURRENCY).map(([d, m]) => deliver(account, d, m).catch(() => false)))
    for (const ok of done) ok ? out.delivered++ : out.failed++
  }
  return out
}

/** Fire and forget, for callers in the middle of saving something. */
export function pushSoon(items) {
  pushItems(items).catch(err => console.error('[push]', err?.message || err))
}

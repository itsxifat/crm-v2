export const dynamic = 'force-dynamic'
import { MobileDevice } from '@/models'
import { route, json, fail } from '@/lib/mobile/http'
import { pushAccount } from '@/lib/mobile/push'
import { accessToken, sendToToken } from '@/lib/mobile/fcm'

// POST /api/settings/push/test — check the key with Google, then push to your own phones.
export const POST = route('POST /api/settings/push/test', async ({ session }) => {
  if (session.user.role !== 'SUPER_ADMIN') return fail('Forbidden', 403)
  const account = await pushAccount()
  if (!account) return fail('Turn push on and add the Firebase key first', 409)
  try { await accessToken(account) } catch (err) { return fail(err.message, 502) }
  const phones = await MobileDevice.find({ userId: session.user.id, revokedAt: null, pushToken: { $type: 'string' } }).lean()
  const results = await Promise.all(phones.map(d => sendToToken(account, d.pushToken, {
    title: 'Push works', body: 'This is a test from Enfinito CRM.', channel: 'other', data: { link: '/admin/notifications', type: 'GENERAL' },
  })))
  return json({ data: { phones: phones.length, delivered: results.filter(r => r.ok).length, error: results.find(r => !r.ok)?.error ?? null } })
})

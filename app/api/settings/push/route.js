export const dynamic = 'force-dynamic'
import { MobileDevice } from '@/models'
import { logActivity } from '@/lib/logActivity'
import { route, json, fail, readBody } from '@/lib/mobile/http'
import { getPushSettings, savePushSettings, SECRET_MASK } from '@/lib/integrations/settings'
import { parseServiceAccount } from '@/lib/mobile/fcm'

const superAdminOnly = (session) => (session.user.role === 'SUPER_ADMIN' ? null : fail('Forbidden', 403))

// The key itself never leaves the server; the project and address say which one is saved.
async function payload() {
  const s = await getPushSettings()
  const { account } = s.serviceAccount ? parseServiceAccount(s.serviceAccount) : {}
  const live = { revokedAt: null, expiresAt: { $gt: new Date() } }
  const [phones, reachable, devices] = await Promise.all([
    MobileDevice.countDocuments(live),
    MobileDevice.countDocuments({ ...live, pushToken: { $type: 'string' } }),
    MobileDevice.find(live).sort({ lastSeenAt: -1 }).limit(100).populate('userId', 'name role').lean(),
  ])
  return {
    enabled: !!s.enabled, hasKey: !!account, projectId: account?.project_id ?? null, clientEmail: account?.client_email ?? null,
    phones, reachable, canSaveSecrets: (process.env.ENCRYPTION_MASTER_KEY ?? '').length >= 64,
    devices: devices.map(d => ({
      id: String(d._id), person: d.userId?.name ?? 'Deleted user', role: d.userId?.role ?? null, name: d.name,
      appVersion: d.appVersion, lastSeenAt: d.lastSeenAt, push: !!d.pushToken,
    })),
  }
}

// GET /api/settings/push — push set-up and the phones signed in (Super Admin).
export const GET = route('GET /api/settings/push', async ({ session }) => superAdminOnly(session) ?? json({ data: await payload() }))

// PUT /api/settings/push — { enabled?, serviceAccount? }; '' removes the key.
export const PUT = route('PUT /api/settings/push', async ({ request, session }) => {
  const denied = superAdminOnly(session)
  if (denied) return denied
  const body = await readBody(request)
  if (!body) return fail('Invalid body', 400)
  const patch = {}
  if (typeof body.enabled === 'boolean') patch.enabled = body.enabled
  if (typeof body.serviceAccount === 'string' && body.serviceAccount !== SECRET_MASK) {
    const raw = body.serviceAccount.trim()
    if (raw) {
      if ((process.env.ENCRYPTION_MASTER_KEY ?? '').length < 64) return fail('Keys are stored encrypted: set ENCRYPTION_MASTER_KEY on the server first', 409)
      const { account, error } = parseServiceAccount(raw)
      if (error) return fail(error, 422, { field: 'serviceAccount' })
      patch.serviceAccount = JSON.stringify({ type: 'service_account', ...account })
    } else {
      patch.serviceAccount = ''
      patch.enabled = false
    }
  }
  const current = await getPushSettings()
  if ((patch.enabled ?? current.enabled) && !(patch.serviceAccount ?? current.serviceAccount)) {
    return fail('Add the Firebase key before turning push on', 422, { field: 'serviceAccount' })
  }
  await savePushSettings(patch)
  logActivity({
    userId: session.user.id, userRole: session.user.role, action: 'UPDATE', entity: 'SETTINGS', entityId: 'mobile_push',
    changes: JSON.stringify({ enabled: patch.enabled, key: patch.serviceAccount === undefined ? 'kept' : patch.serviceAccount ? 'changed' : 'removed' }), request,
  })
  return json({ data: await payload() })
})

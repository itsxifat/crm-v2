export const dynamic = 'force-dynamic'
import { PushBroadcast, MobileDevice, Employee } from '@/models'
import { requirePerm } from '@/lib/rbac'
import { logActivity } from '@/lib/logActivity'
import { route, json, fail, readBody } from '@/lib/mobile/http'
import { broadcastSchema, sendBroadcast } from '@/lib/mobile/broadcast'
import { pushAccount } from '@/lib/mobile/push'
import { rangeFromParams } from '@/lib/dateRange'
import { ciContains } from '@/lib/searchMatch'

// GET /api/push/broadcasts — what was sent, and how many phones pushes reach.
export const GET = route('GET /api/push/broadcasts', async ({ request, session }) => {
  const denied = requirePerm(session, 'system.push.send')
  if (denied) return denied
  const sp = new URL(request.url).searchParams
  const { range, error } = rangeFromParams(sp)
  if (error) return fail(error, 400)
  const search = (sp.get('search') ?? '').trim().slice(0, 100)
  const filter = {
    ...(range ? { createdAt: range } : {}),
    ...(search ? { $or: [{ title: ciContains(search) }, { message: ciContains(search) }, { sentByName: ciContains(search) }] } : {}),
  }
  const live = { revokedAt: null, expiresAt: { $gt: new Date() } }
  const [rows, phones, reachable, account, emps] = await Promise.all([
    PushBroadcast.find(filter).sort({ createdAt: -1 }).limit(50),
    MobileDevice.countDocuments(live),
    MobileDevice.countDocuments({ ...live, pushToken: { $type: 'string' } }),
    pushAccount(),
    Employee.find({ resigned: { $ne: true } }).select('department').lean(),
  ])
  return json({
    data: rows,
    meta: {
      phones, reachable, pushReady: !!account,
      departments: [...new Set(emps.map(e => String(e.department ?? '').trim()).filter(Boolean))].sort(),
    },
  })
})

// POST /api/push/broadcasts — { title, message, link?, audience }: send it now.
export const POST = route('POST /api/push/broadcasts', async ({ request, session }) => {
  const denied = requirePerm(session, 'system.push.send')
  if (denied) return denied
  const parsed = broadcastSchema.safeParse(await readBody(request))
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? 'Check the form', 422, { field: parsed.error.issues[0]?.path?.join('.') })
  const result = await sendBroadcast(parsed.data, session)
  if (result.error) return fail(result.error, 422)
  logActivity({
    userId: session.user.id, userRole: session.user.role, action: 'CREATE', entity: 'PUSH_BROADCAST', entityId: result.broadcast.id,
    changes: JSON.stringify({ title: parsed.data.title, audience: parsed.data.audience.type, recipients: result.broadcast.recipients }), request,
  })
  return json({ data: result.broadcast, meta: { pushReady: result.pushReady } }, 201)
})

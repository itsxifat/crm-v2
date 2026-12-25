export const dynamic = 'force-dynamic'
import { requireStaff } from '@/lib/rbac'
import { Notification } from '@/models'
import { route, json } from '@/lib/mobile/http'
import { todayFor } from '@/lib/mobile/today'

// GET /api/mobile/home — staff: today's agenda, decisions waiting, unread count.
// Company figures come from /api/dashboard/stats, which applies its own permissions.
export const GET = route('GET /api/mobile/home', async ({ session }) => {
  const denied = requireStaff(session)
  if (denied) return denied
  const [today, unread] = await Promise.all([
    todayFor(session), Notification.countDocuments({ userId: session.user.id, isRead: false }),
  ])
  return json({ data: { ...today, unread } })
})

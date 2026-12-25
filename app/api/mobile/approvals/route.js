export const dynamic = 'force-dynamic'
import { requireStaff } from '@/lib/rbac'
import { route, json } from '@/lib/mobile/http'
import { approvalItems } from '@/lib/mobile/approvals'

// GET /api/mobile/approvals — everything waiting for this person's decision, newest first.
export const GET = route('GET /api/mobile/approvals', async ({ session }) =>
  requireStaff(session) ?? json({ data: await approvalItems(session) }))

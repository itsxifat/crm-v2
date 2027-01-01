import { redirect } from 'next/navigation'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { canDo } from '@/lib/rbac'
import Performance from '@/components/tasks/Performance'

export const metadata = { title: 'Performance' }

// Who can't see everybody's result gets their own.
export default async function Page() {
  if (!canDo(await getServerSession(authOptions), 'tasks.performance')) redirect('/admin/tasks/performance/me')
  return <Performance />
}

'use client'

import { useState } from 'react'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { LifeBuoy, ListChecks } from 'lucide-react'
import PageHeader from '@/components/ui/PageHeader'
import Tabs from '@/components/ui/Tabs'
import TicketList from './TicketList'
import TaskList from './TaskList'

/**
 * The Support page of the admin, freelancer and supplier panels: tickets, and the work
 * given on them. ?tab=work opens the second; ?projectId= / ?clientId= with &name= limit
 * the tickets (links from a project's or customer's page).
 */
export default function SupportHome({ base, partner = false }) {
  const params = useSearchParams(), router = useRouter(), path = usePathname()
  const [tab, setTab]   = useState(params.get('tab') === 'work' ? 'work' : 'tickets')
  const key = ['projectId', 'clientId'].find(k => params.get(k))
  const only = key && !partner ? { key, id: params.get(key), name: params.get('name') || (key === 'projectId' ? 'one project' : 'one customer') } : null
  const go = (v) => { setTab(v); window.history.replaceState(null, '', v === 'work' ? `${path}?tab=work` : path) }

  return (
    <div className="space-y-6">
      <PageHeader title="Support" description={partner ? 'Tickets we added you to' : 'Tickets from customers, and the work on them'}
        actions={<Tabs value={tab} onChange={go} tabs={[{ value: 'tickets', label: 'Tickets', icon: LifeBuoy }, { value: 'work', label: partner ? 'My work' : 'Work', icon: ListChecks }]} />} />
      {tab === 'tickets' ? <TicketList base={base} partner={partner} only={only} onClearOnly={() => router.replace(path)} /> : <TaskList base={base} mine={partner} />}
    </div>
  )
}

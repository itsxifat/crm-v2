'use client'

import { useState } from 'react'
import toast from 'react-hot-toast'
import { AlertTriangle, Check } from 'lucide-react'
import { Card } from '@/components/ui/Card'
import Button from '@/components/ui/Button'
import EmptyState from '@/components/ui/EmptyState'
import { PageLoader } from '@/components/ui/LoadingSpinner'
import PageHeader from '@/components/ui/PageHeader'
import Composer from './Composer'
import Conversation, { SolvedLine } from './Conversation'
import { About, StatusBadge, UrgencyBadge, when } from './bits'
import { call, useLive } from './api'

/** One ticket as its customer sees it. */
export default function ClientTicket({ id }) {
  const { data, error, reload, setData } = useLive(`/api/client/tickets/${id}`, { every: 15_000 })
  const [busy, setBusy] = useState(false)

  if (error && !data) return <Card className="mx-auto max-w-3xl"><EmptyState icon={AlertTriangle} title={error.message} action={<Button variant="outline" size="sm" href="/client/support">Back to support</Button>} /></Card>
  if (!data) return <PageLoader />
  const t = data.data

  async function solved() {
    setBusy(true)
    try { setData(await call(`/api/client/tickets/${id}`, { method: 'PATCH', body: { status: 'RESOLVED' } })); toast.success('Good to hear. Write here if it comes back') }
    catch (err) { toast.error(err.message) } finally { setBusy(false) }
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <PageHeader back="/client/support" backLabel="Support" title={t.subject} meta={<><StatusBadge status={t.status} client /><UrgencyBadge urgency={t.urgency} /></>}
        description={<span className="flex flex-wrap items-center gap-x-2"><span className="tabular-nums">{t.number}</span><About about={t.about} /><span>Opened {when(t.createdAt)}{t.openedBy ? ` by ${t.openedBy}` : ''}</span></span>}
        actions={t.status !== 'RESOLVED' && <Button variant="outline" onClick={solved} loading={busy}>{!busy && <Check />} It&apos;s solved</Button>} />
      <Card>
        <div className="space-y-4 p-4 sm:p-5">
          <Conversation messages={t.messages} side="CLIENT" />
          {t.status === 'RESOLVED' && <SolvedLine>Resolved {when(t.resolvedAt)}. Not fixed after all? Write below and the ticket opens again.</SolvedLine>}
        </div>
        <div className="border-t border-gray-100 p-4 sm:p-5"><Composer url={`/api/client/tickets/${id}/messages`} onSent={reload} placeholder={t.messages.some(m => m.team) ? 'Write a reply…' : 'Anything to add?'} /></div>
      </Card>
    </div>
  )
}

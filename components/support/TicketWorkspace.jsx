'use client'

import { useState } from 'react'
import Link from 'next/link'
import toast from 'react-hot-toast'
import { AlertTriangle, Mail, Pencil } from 'lucide-react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card'
import Button, { buttonVariants } from '@/components/ui/Button'
import EmptyState from '@/components/ui/EmptyState'
import { PageLoader } from '@/components/ui/LoadingSpinner'
import PageHeader from '@/components/ui/PageHeader'
import Select from '@/components/ui/Select'
import CallButton from '@/components/telephony/CallButton'
import { STATUS, STATUSES, URGENCIES, URGENCY } from '@/lib/support/constants'
import AssignDialog from './AssignDialog'
import Composer from './Composer'
import Conversation from './Conversation'
import PeoplePanel from './PeoplePanel'
import { About, StatusBadge, UrgencyBadge, when } from './bits'
import { call, useLive } from './api'

const Row = ({ label, children }) => <div className="flex items-start justify-between gap-4 text-[13px]"><dt className="shrink-0 text-muted-foreground">{label}</dt><dd className="min-w-0 text-right text-gray-900">{children}</dd></div>

function Customer({ ticket, projectHref }) {
  const c = ticket.contact
  const mail = c?.composeTo && `/admin/mail?${new URLSearchParams({ compose: '1', to: c.composeTo, subject: `[${ticket.number}] ${ticket.subject}` })}`
  return (
    <Card>
      <CardHeader><CardTitle>Customer</CardTitle></CardHeader>
      <CardContent>
        <dl className="space-y-2.5">
          <Row label="Company">{c?.href ? <Link href={c.href} className="font-medium underline-offset-4 hover:underline">{ticket.client.name}</Link> : <span className="font-medium">{ticket.client.name}</span>}</Row>
          {c && <Row label="Opened by">{c.name}{!c.active && <span className="block text-xs text-amber-700">No longer has access</span>}</Row>}
          {c?.email && <Row label="Email"><span className="break-all">{c.email}</span></Row>}
          {c?.phone && <Row label="Phone"><span className="inline-flex items-center gap-2 tabular-nums">{c.phone}<CallButton target={c.call} label={c.name} size="xs" /></span></Row>}
          {c?.companyPhone && <Row label="Company phone"><span className="inline-flex items-center gap-2 tabular-nums">{c.companyPhone}{c.companyCall && <CallButton target={c.companyCall} label={ticket.client.name} size="xs" />}</span></Row>}
          <Row label="About">{projectHref && ticket.about?.type === 'PROJECT' ? <Link href={projectHref} className="underline-offset-4 hover:underline"><About about={ticket.about} /></Link> : <About about={ticket.about} />}</Row>
          <Row label="Opened">{when(ticket.createdAt)}</Row>
          {ticket.firstReplyAt && <Row label="First answer">{when(ticket.firstReplyAt)}</Row>}
          {ticket.resolvedAt && <Row label="Resolved">{when(ticket.resolvedAt)}</Row>}
        </dl>
        {mail && <Link href={mail} className={buttonVariants({ variant: 'outline', size: 'sm', className: 'mt-4 w-full' })}><Mail /> Write an email</Link>}
      </CardContent>
    </Card>
  )
}

/** One ticket for whoever works on it: staff (admin panel), freelancers, agencies and suppliers. */
export default function TicketWorkspace({ id, base, projectBase = null }) {
  const { data, error, reload, setData } = useLive(`/api/support/tickets/${id}`, { every: 15_000 })
  const [assign, setAssign] = useState(false)
  const [saving, setSaving] = useState(false)

  if (error && !data) return <Card><EmptyState icon={AlertTriangle} title={error.message} description={error.status === 404 ? 'It may have been closed to you, or the link is wrong.' : undefined} action={<Button variant="outline" size="sm" href={base}>Back to tickets</Button>} /></Card>
  if (!data) return <PageLoader />
  const t = data.data

  async function change(body) {
    setSaving(true)
    try { setData(await call(`/api/support/tickets/${id}`, { method: 'PATCH', body })) } catch (err) { toast.error(err.message) } finally { setSaving(false) }
  }
  async function email(m) {
    const wait = toast.loading('Sending the email')
    try {
      const { data: r } = await call(`/api/support/messages/${m.id}/email`, { method: 'POST' })
      if (r.state === 'SENT' && !r.error) toast.success('Emailed', { id: wait }); else toast.error(r.error || 'The email was not sent', { id: wait })
    } catch (err) { toast.error(err.message, { id: wait }) }
    reload()
  }

  return (
    <div className="space-y-6">
      <PageHeader back={base} backLabel="Tickets" title={t.subject} description={`${t.number} · ${t.client.name}`}
        meta={<><StatusBadge status={t.status} /><UrgencyBadge urgency={t.urgency} /></>}
        actions={(t.can.status || t.can.manage) && (
          <>
            {t.can.manage && <span className="w-28" title="Urgency"><Select size="sm" value={t.urgency} disabled={saving} onChange={v => v && v !== t.urgency && change({ urgency: v })} options={URGENCIES.map(u => ({ value: u, label: URGENCY[u].label }))} /></span>}
            {t.can.status && <span className="w-48" title="Status"><Select size="sm" value={t.status} disabled={saving} onChange={v => v && v !== t.status && change({ status: v })} options={STATUSES.map(s => ({ value: s, label: STATUS[s].label }))} /></span>}
          </>
        )} />

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
        <Card className="min-w-0">
          <div className="p-4 sm:p-5"><Conversation messages={t.messages} side="TEAM" onEmail={t.can.staff && t.can.reply ? email : undefined} /></div>
          <div className="border-t border-gray-100 p-4 sm:p-5">
            {t.can.reply
              ? <Composer url={`/api/support/tickets/${id}/messages`} onSent={reload} notes staff={t.can.staff} canStatus={t.can.status} status={t.status} placeholder="Answer the customer…" />
              : <p className="flex items-center gap-2 text-sm text-muted-foreground"><Pencil className="size-4 shrink-0" /> You can read this ticket. To answer, ask its manager to add you.</p>}
          </div>
        </Card>
        <div className="space-y-6">
          <PeoplePanel ticket={t} onAssign={() => setAssign(true)} reload={reload} />
          <Customer ticket={t} projectHref={projectBase && t.can.staff && t.about?.type === 'PROJECT' ? `${projectBase}/${t.about.id}` : null} />
        </div>
      </div>
      {t.can.manage && <AssignDialog open={assign} onOpenChange={setAssign} ticket={t} onDone={reload} />}
    </div>
  )
}

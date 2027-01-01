'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import toast from 'react-hot-toast'
import { AlertTriangle, Box, FolderOpen, MessageCircleQuestion, Search } from 'lucide-react'
import { Card } from '@/components/ui/Card'
import Button from '@/components/ui/Button'
import EmptyState from '@/components/ui/EmptyState'
import { Field, Input, Textarea } from '@/components/ui/Input'
import { PageLoader } from '@/components/ui/LoadingSpinner'
import PageHeader from '@/components/ui/PageHeader'
import { rowMatches } from '@/components/ui/ListFilters'
import { cn } from '@/lib/utils'
import { LIMITS, URGENCIES, URGENCY, fileSize } from '@/lib/support/constants'
import { AttachButton, PickedFiles, addFiles, eventFiles } from './Files'
import { postForm, useLive } from './api'

function Choice({ on, onPick, icon: Icon, title, sub, name }) {
  return (
    <label className={cn('flex cursor-pointer items-center gap-3 rounded-lg border px-3 py-2.5 transition-colors has-[:focus-visible]:ring-[3px] has-[:focus-visible]:ring-ring/50', on ? 'border-gray-900 bg-gray-50 ring-1 ring-gray-900' : 'border-gray-200 hover:border-gray-300')}>
      <input type="radio" name={name} checked={on} onChange={onPick} className="sr-only" />
      {Icon && <Icon className="size-4 shrink-0 text-gray-500" />}
      <span className="min-w-0"><span className="block truncate text-sm font-medium text-gray-900">{title}</span>{sub && <span className="block truncate text-xs text-muted-foreground">{sub}</span>}</span>
    </label>
  )
}

/** A customer opens a ticket: what it is about, how urgent, what happened, files. */
export default function NewTicket({ project, product }) {
  const router = useRouter()
  const { data, error } = useLive('/api/client/tickets/options')
  const [about, setAbout]     = useState(null)        // null until they chose; '' = something else
  const [find, setFind]       = useState('')
  const [urgency, setUrgency] = useState('MEDIUM')
  const [subject, setSubject] = useState('')
  const [body, setBody]       = useState('')
  const [files, setFiles]     = useState([])
  const [tried, setTried]     = useState(false)
  const [sent, setSent]       = useState(null)
  const [over, setOver]       = useState(false)
  const options = data?.data

  // Opened from a project's page, or for one product: chosen already.
  useEffect(() => {
    if (!options) return
    if (options.projects.some(p => p.id === project)) setAbout(`project:${project}`)
    else if (options.products.some(p => p.id === product)) setAbout(`product:${product}`)
    else if (!options.projects.length && !options.products.length) setAbout('')
  }, [options, project, product])

  if (error && !data) return <Card className="mx-auto max-w-2xl"><EmptyState icon={AlertTriangle} title={error.message} action={<Button variant="outline" size="sm" href={error.status === 409 ? '/client/select-company' : '/client/support'}>{error.status === 409 ? 'Choose a company' : 'Back'}</Button>} /></Card>
  if (!options) return <PageLoader />

  const many = options.projects.length > 8
  const chosen = about?.startsWith('project:') ? options.projects.find(p => `project:${p.id}` === about) : null
  const matching = many ? options.projects.filter(p => p === chosen || rowMatches([p.name, p.code], find)) : options.projects
  const shown = find ? matching : matching.slice(0, 8)
  if (chosen && !shown.includes(chosen)) shown.unshift(chosen)
  const wrong = { about: about === null, subject: !subject.trim(), body: !body.trim() }
  const busy = sent !== null
  const take = (list) => setFiles(f => addFiles(f, list))

  async function submit(e) {
    e.preventDefault()
    setTried(true)
    if (busy || Object.values(wrong).some(Boolean)) { if (!busy) document.getElementById(wrong.about ? 'ticket-about' : wrong.subject ? 'ticket-subject' : 'ticket-body')?.scrollIntoView({ block: 'center', behavior: 'smooth' }); return }
    setSent(0)
    try {
      const { data: t } = await postForm('/api/client/tickets', { about, urgency, subject: subject.trim(), body: body.trim() }, files, setSent)
      toast.success(`Ticket ${t.number} is open`)
      router.replace(`/client/support/${t.id}`)
    } catch (err) { toast.error(err.message); setSent(null) }
  }

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <PageHeader back="/client/support" backLabel="Support" title="New ticket" />
      <form onSubmit={submit} className="space-y-6" noValidate>
        <Card className="space-y-6 p-5 sm:p-6">
          <fieldset id="ticket-about">
            <legend className="mb-2 text-sm font-medium text-gray-900">What is it about?</legend>
            <div className="space-y-4">
              {options.projects.length > 0 && (
                <div>
                  <p className="mb-1.5 text-[13px] text-muted-foreground">Your projects</p>
                  {many && <div className="relative mb-2"><Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-gray-400" /><Input value={find} onChange={e => setFind(e.target.value)} placeholder={`Search ${options.projects.length} projects`} aria-label="Search projects" className="pl-9" /></div>}
                  <div className="grid gap-2 sm:grid-cols-2">{shown.map(p => <Choice key={p.id} name="about" on={about === `project:${p.id}`} onPick={() => setAbout(`project:${p.id}`)} icon={FolderOpen} title={p.name} sub={p.code} />)}</div>
                  {many && !shown.length && <p className="text-[13px] text-muted-foreground">No project matches</p>}
                </div>
              )}
              {options.products.length > 0 && (
                <div>
                  <p className="mb-1.5 text-[13px] text-muted-foreground">Products you use</p>
                  <div className="grid gap-2 sm:grid-cols-2">{options.products.map(p => <Choice key={p.id} name="about" on={about === `product:${p.id}`} onPick={() => setAbout(`product:${p.id}`)} icon={Box} title={p.label} sub={p.description} />)}</div>
                </div>
              )}
              <div className="grid gap-2 sm:grid-cols-2"><Choice name="about" on={about === ''} onPick={() => setAbout('')} icon={MessageCircleQuestion} title="Something else" sub="Billing, your account, a new idea" /></div>
            </div>
            {tried && wrong.about && <p className="mt-1.5 text-xs text-red-600">Choose what it is about</p>}
          </fieldset>

          <fieldset>
            <legend className="mb-2 text-sm font-medium text-gray-900">How urgent is it?</legend>
            <div className="grid gap-2 sm:grid-cols-2">{URGENCIES.map(u => <Choice key={u} name="urgency" on={urgency === u} onPick={() => setUrgency(u)} title={URGENCY[u].label} sub={URGENCY[u].hint} />)}</div>
          </fieldset>

          <Field label="Subject" htmlFor="ticket-subject" error={tried && wrong.subject && 'Say in a few words what it is'}>
            <Input id="ticket-subject" value={subject} maxLength={LIMITS.subject} invalid={tried && wrong.subject} onChange={e => setSubject(e.target.value)} placeholder="Checkout page shows an error" />
          </Field>

          <Field label="What happened?" htmlFor="ticket-body" error={tried && wrong.body && 'Describe the issue so we can help'}>
            <div onDragOver={(e) => { if (e.dataTransfer?.types?.includes('Files')) { e.preventDefault(); setOver(true) } }} onDragLeave={() => setOver(false)} onDrop={(e) => { const f = eventFiles(e); setOver(false); if (f.length) { e.preventDefault(); take(f) } }}>
              <Textarea id="ticket-body" rows={7} value={body} maxLength={LIMITS.body} invalid={tried && wrong.body} className={cn(over && 'border-gray-900 ring-[3px] ring-ring/30')} onChange={e => setBody(e.target.value)} onPaste={(e) => { const f = eventFiles(e); if (f.length) { e.preventDefault(); take(f) } }} placeholder="What were you doing, what did you expect, and what did you see instead?" />
            </div>
          </Field>

          <div>
            <PickedFiles files={files} disabled={busy} onRemove={i => setFiles(f => f.filter((_, n) => n !== i))} />
            <div className={cn('flex flex-wrap items-center gap-x-3', files.length && 'mt-2')}>
              <AttachButton disabled={busy} onFiles={take} className="-ml-2" />
              <span className="text-xs text-muted-foreground">Screenshots, videos, documents. Up to {LIMITS.files} files, {fileSize(LIMITS.fileBytes)} each</span>
            </div>
          </div>
        </Card>
        <div className="flex justify-end gap-2">
          <Button variant="outline" href="/client/support" disabled={busy}>Cancel</Button>
          <Button type="submit" loading={busy}>{busy ? (files.length && sent < 1 ? `Uploading ${Math.round(sent * 100)}%` : 'Sending') : 'Open ticket'}</Button>
        </div>
      </form>
    </div>
  )
}

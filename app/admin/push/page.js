'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import toast from 'react-hot-toast'
import { BellRing, Send, X } from 'lucide-react'
import { useSession } from 'next-auth/react'
import { cn, formatDate } from '@/lib/utils'
import PageHeader from '@/components/ui/PageHeader'
import Button from '@/components/ui/Button'
import Badge from '@/components/ui/Badge'
import EmptyState from '@/components/ui/EmptyState'
import LoadingSpinner from '@/components/ui/LoadingSpinner'
import PeoplePicker from '@/components/ui/PeoplePicker'
import { Card, CardHeader, CardTitle } from '@/components/ui/Card'
import { Field, Input, Textarea, NativeSelect } from '@/components/ui/Input'
import ListFilters, { NoMatches } from '@/components/ui/ListFilters'
import { NO_RANGE, addRange } from '@/lib/dateRange'

const AUDIENCES = [
  ['ALL_STAFF', 'All staff'], ['ROLES', 'Roles'], ['DEPARTMENTS', 'Departments'], ['USERS', 'Chosen people'], ['CLIENTS', 'All clients'], ['FREELANCERS', 'All freelancers'],
]
const ROLES = [['SUPER_ADMIN', 'Super Admin'], ['MANAGER', 'Manager'], ['EMPLOYEE', 'Employee']]
const LABEL = Object.fromEntries([...AUDIENCES, ...ROLES])

function audienceLabel(a) {
  if (a?.type === 'ROLES') return a.roles.map(r => LABEL[r]).join(', ')
  if (a?.type === 'DEPARTMENTS') return a.departments.join(', ')
  if (a?.type === 'USERS') return `${a.userIds.length} chosen ${a.userIds.length === 1 ? 'person' : 'people'}`
  return LABEL[a?.type] ?? ''
}

function Chips({ options, value, onChange }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {options.map(([id, label]) => {
        const on = value.includes(id)
        return (
          <button key={id} type="button" aria-pressed={on} onClick={() => onChange(on ? value.filter(v => v !== id) : [...value, id])}
            className={cn('rounded-full border px-3 py-1 text-sm transition-colors', on ? 'border-gray-900 bg-gray-900 text-white' : 'border-gray-200 text-gray-700 hover:bg-gray-50')}>
            {label}
          </button>
        )
      })}
    </div>
  )
}

export default function PushPage() {
  const { data: session } = useSession()
  const [rows, setRows] = useState(null)
  const [meta, setMeta] = useState(null)
  const [error, setError] = useState(null)
  const [title, setTitle] = useState('')
  const [message, setMessage] = useState('')
  const [link, setLink] = useState('')
  const [type, setType] = useState('ALL_STAFF')
  const [roles, setRoles] = useState([])
  const [departments, setDepartments] = useState([])
  const [people, setPeople] = useState([])
  const [sending, setSending] = useState(false)
  const [search, setSearch] = useState('')
  const [range, setRange] = useState(NO_RANGE)
  const filtered = !!(search.trim() || range.from || range.to)

  const load = useCallback(async () => {
    try {
      const qs = addRange(new URLSearchParams(), range)
      if (search.trim()) qs.set('search', search.trim())
      const res = await fetch(`/api/push/broadcasts?${qs}`)
      const j = await res.json()
      if (!res.ok) throw new Error(j.error)
      setRows(j.data); setMeta(j.meta); setError(null)
    } catch (err) { setError(err.message || 'Could not load') }
  }, [search, range])
  useEffect(() => { load() }, [load])

  const audienceReady = { ROLES: roles.length, DEPARTMENTS: departments.length, USERS: people.length }[type] ?? 1
  const ready = title.trim() && message.trim() && audienceReady

  async function submit(e) {
    e.preventDefault()
    setSending(true)
    try {
      const res = await fetch('/api/push/broadcasts', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title, message, link: link.trim() || null, audience: { type, roles, departments, userIds: people.map(p => p.userId) } }),
      })
      const j = await res.json()
      if (!res.ok) throw new Error(j.error)
      toast.success(`Sent to ${j.data.recipients} ${j.data.recipients === 1 ? 'person' : 'people'}`)
      setTitle(''); setMessage(''); setLink('')
      load()
    } catch (err) { toast.error(err.message || 'Could not send') } finally { setSending(false) }
  }

  if (error && !rows) return <EmptyState icon={BellRing} title="Could not load push notifications" description={error} action={<Button variant="outline" onClick={load}>Try again</Button>} />

  return (
    <div className="space-y-6">
      <PageHeader title="Push notifications" description={meta ? `${meta.reachable} of ${meta.phones} phones reachable` : undefined} />

      {meta && !meta.pushReady && (
        <p className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          Push is off, so messages only reach the notification list.
          {session?.user?.role === 'SUPER_ADMIN' && <> <Link href="/admin/config?tab=mobile" className="font-medium underline">Set it up</Link></>}
        </p>
      )}

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
        <Card as="form" onSubmit={submit} className="space-y-4 p-5">
          <Field label="Title" htmlFor="push-title" required>
            <Input id="push-title" value={title} maxLength={80} onChange={e => setTitle(e.target.value)} placeholder="Office closed on Thursday" />
          </Field>
          <Field label="Message" htmlFor="push-message" required>
            <Textarea id="push-message" value={message} maxLength={400} onChange={e => setMessage(e.target.value)} />
          </Field>
          <Field label="Opens" htmlFor="push-link" hint="A CRM page, like /admin/leaves. Leave empty for none">
            <Input id="push-link" value={link} onChange={e => setLink(e.target.value)} placeholder="/admin/leaves" />
          </Field>
          <Field label="Send to" htmlFor="push-audience">
            <NativeSelect id="push-audience" value={type} onChange={e => setType(e.target.value)}>
              {AUDIENCES.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
            </NativeSelect>
          </Field>
          {type === 'ROLES' && <Chips options={ROLES} value={roles} onChange={setRoles} />}
          {type === 'DEPARTMENTS' && <Chips options={(meta?.departments ?? []).map(d => [d, d])} value={departments} onChange={setDepartments} />}
          {type === 'USERS' && (
            <div className="space-y-2">
              <PeoplePicker types={['EMPLOYEE']} value={null} placeholder="Add a person"
                filter={p => p.userId && !people.some(x => x.userId === p.userId)}
                onChange={p => p?.userId && setPeople(l => [...l, p])} />
              <div className="flex flex-wrap gap-1.5">
                {people.map(p => (
                  <span key={p.userId} className="inline-flex items-center gap-1 rounded-full bg-gray-100 py-1 pl-3 pr-1.5 text-sm text-gray-800">
                    {p.name}
                    <button type="button" aria-label={`Remove ${p.name}`} onClick={() => setPeople(l => l.filter(x => x.userId !== p.userId))} className="rounded-full p-0.5 hover:bg-gray-200"><X className="size-3.5" /></button>
                  </span>
                ))}
              </div>
            </div>
          )}
          <Button type="submit" className="w-full" disabled={!ready || sending} loading={sending}>{!sending && <Send />} Send now</Button>
        </Card>

        <Card className="overflow-hidden">
          <CardHeader><CardTitle>Sent</CardTitle></CardHeader>
          <ListFilters search={search} onSearch={setSearch} range={range} onRange={setRange} debounceMs={300} dateLabel="Sent any day" className="border-t border-gray-100 px-5 py-3" />
          {!rows ? <div className="flex justify-center py-12"><LoadingSpinner /></div>
            : rows.length === 0 && filtered ? <NoMatches onClear={() => { setSearch(''); setRange(NO_RANGE) }} />
            : rows.length === 0 ? <EmptyState icon={BellRing} title="Nothing sent yet" description="Messages you send appear here." />
              : (
                <ul className="divide-y divide-gray-100 border-t border-gray-100">
                  {rows.map(r => (
                    <li key={r.id} className="px-5 py-3.5">
                      <div className="flex items-start justify-between gap-3">
                        <p className="min-w-0 text-sm font-medium text-gray-900">{r.title}</p>
                        <span className="shrink-0 text-xs text-muted-foreground">{formatDate(r.createdAt)}</span>
                      </div>
                      <p className="mt-0.5 text-sm text-gray-600">{r.message}</p>
                      <p className="mt-1.5 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                        <Badge>{audienceLabel(r.audience)}</Badge>
                        {r.recipients} {r.recipients === 1 ? 'person' : 'people'}, {r.delivered} {r.delivered === 1 ? 'phone' : 'phones'} reached{r.sentByName ? `, by ${r.sentByName}` : ''}
                      </p>
                    </li>
                  ))}
                </ul>
              )}
        </Card>
      </div>
    </div>
  )
}

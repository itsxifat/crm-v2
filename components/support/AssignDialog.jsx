'use client'

import { useEffect, useRef, useState } from 'react'
import toast from 'react-hot-toast'
import { Check, Loader2, Search, X } from 'lucide-react'
import Modal, { ModalFooter } from '@/components/ui/Modal'
import Button from '@/components/ui/Button'
import Avatar from '@/components/ui/Avatar'
import DatePicker from '@/components/ui/DatePicker'
import { Field, Input } from '@/components/ui/Input'
import { cn } from '@/lib/utils'
import { KIND, KINDS, LIMITS } from '@/lib/support/constants'
import { KindBadge } from './bits'
import { call } from './api'

const keyOf = (p) => `${p.kind}:${p.id}`

/** Pick one or several employees, freelancers, agencies and suppliers, and what they should do. */
export default function AssignDialog({ open, onOpenChange, ticket, onDone }) {
  const [q, setQ]           = useState('')
  const [kind, setKind]     = useState(null)
  const [found, setFound]   = useState(null)
  const [picked, setPicked] = useState([])
  const [task, setTask]     = useState('')
  const [due, setDue]       = useState(null)
  const [busy, setBusy]     = useState(false)
  const seq = useRef(0)
  const on = new Set(ticket.people.map(p => p.userId))

  useEffect(() => { if (open) { setQ(''); setKind(null); setPicked([]); setTask(''); setDue(null); setFound(null) } }, [open])
  useEffect(() => {
    if (!open) return undefined
    const n = ++seq.current
    const t = setTimeout(async () => {
      try {
        const { data } = await call(`/api/support/people?${new URLSearchParams({ ticketId: ticket.id, q, ...(kind ? { kind } : {}) })}`)
        if (n === seq.current) setFound(data)
      } catch (err) { if (n === seq.current) { setFound([]); toast.error(err.message) } }
    }, q ? 220 : 0)
    return () => clearTimeout(t)
  }, [open, q, kind, ticket.id])

  const toggle = (p) => setPicked(list => (list.some(x => keyOf(x) === keyOf(p)) ? list.filter(x => keyOf(x) !== keyOf(p)) : [...list, p]))
  const allOn  = picked.length > 0 && picked.every(p => on.has(p.userId))
  const invites = picked.filter(p => p.login === 'INVITE')
  const waiting = picked.filter(p => p.login === 'UNVERIFIED')

  async function save() {
    setBusy(true)
    try {
      await call(`/api/support/tickets/${ticket.id}/people`, { method: 'POST', body: { people: picked.map(({ kind: k, id }) => ({ kind: k, id })), task: task.trim() || null, dueDate: task.trim() ? due : null } })
      toast.success(picked.length === 1 ? `${picked[0].name} ${task.trim() ? 'has the work' : 'is on the ticket'}` : `${picked.length} people ${task.trim() ? 'have the work' : 'are on the ticket'}`)
      onOpenChange(false); await onDone?.()
    } catch (err) { toast.error(err.message) } finally { setBusy(false) }
  }

  return (
    <Modal open={open} onOpenChange={(v) => !busy && onOpenChange(v)} size="lg" title="Assign people" description="They join the conversation, can answer the customer under their own name, and are told right away.">
      <div className="space-y-4">
        <div>
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-gray-400" />
            <Input autoFocus value={q} onChange={e => setQ(e.target.value)} placeholder="Name, skill, department or company" className="pl-9" aria-label="Search people" />
            {found === null && <Loader2 className="absolute right-3 top-1/2 size-4 -translate-y-1/2 animate-spin text-gray-400" />}
          </div>
          <div className="mt-2 flex flex-wrap gap-1">
            {[null, ...KINDS].map(k => (
              <button key={k ?? 'all'} type="button" aria-pressed={kind === k} onClick={() => { setKind(k); setFound(null) }} className={cn('rounded-md px-2.5 py-1 text-[13px] transition-colors', kind === k ? 'bg-gray-900 text-white' : 'text-gray-600 hover:bg-gray-100')}>{k ? KIND[k].plural : 'Everyone'}</button>
            ))}
          </div>
        </div>

        <div className="h-56 overflow-y-auto rounded-lg border border-gray-200/80 p-1" role="listbox" aria-multiselectable="true" aria-label="People">
          {found?.length === 0 && <p className="px-4 py-10 text-center text-sm text-muted-foreground">{q ? `Nobody matches "${q}"` : kind ? `There are no ${KIND[kind].plural.toLowerCase()} yet` : 'Nobody found'}</p>}
          {found?.map(p => {
            const chosen = picked.some(x => keyOf(x) === keyOf(p)), off = p.login === 'NO_EMAIL'
            return (
              <button key={keyOf(p)} type="button" role="option" aria-selected={chosen} disabled={off} onClick={() => toggle(p)}
                className={cn('flex w-full items-center gap-2.5 rounded-md px-2 py-1.5 text-left transition-colors', off ? 'cursor-not-allowed opacity-50' : 'hover:bg-gray-100', chosen && 'bg-gray-100')}>
                <Avatar name={p.name} src={p.avatar} size="sm" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium text-gray-900">{p.name}</span>
                  <span className="block truncate text-xs text-muted-foreground">{off ? 'Add an email on the Vendors page first' : on.has(p.userId) ? 'Already on this ticket' : p.login === 'INVITE' ? `${p.sub} · gets a login by email` : p.login === 'UNVERIFIED' ? `${p.sub} · not verified yet` : p.sub}</span>
                </span>
                <KindBadge kind={p.kind} />
                <span className={cn('flex size-5 items-center justify-center rounded-md border', chosen ? 'border-gray-900 bg-gray-900 text-white' : 'border-gray-300')}>{chosen && <Check className="size-3.5" />}</span>
              </button>
            )
          })}
        </div>

        {picked.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {picked.map(p => <span key={keyOf(p)} className="inline-flex items-center gap-1 rounded-full bg-gray-100 py-1 pl-2.5 pr-1 text-[13px] text-gray-900">{p.name}<button type="button" onClick={() => toggle(p)} aria-label={`Leave out ${p.name}`} className="inline-flex size-5 items-center justify-center rounded-full text-gray-500 hover:bg-gray-200"><X className="size-3" /></button></span>)}
          </div>
        )}
        {invites.length > 0 && <p className="text-[13px] text-muted-foreground">{invites.map(p => p.name).join(', ')} {invites.length === 1 ? 'gets' : 'get'} a supplier login; an email tells them how to set a password.</p>}
        {waiting.length > 0 && <p className="text-[13px] text-orange-700">{waiting.map(p => p.name).join(', ')} can&apos;t open the ticket until their profile is verified and approved.</p>}

        <div className="grid gap-4 sm:grid-cols-[1fr_180px]">
          <Field label="What should they do?" htmlFor="assign-task" hint="Optional. Each person gets it as their own task."><Input id="assign-task" value={task} maxLength={LIMITS.task} onChange={e => setTask(e.target.value)} placeholder="Fix the checkout page" /></Field>
          <Field label="Due"><DatePicker value={due} onChange={setDue} placeholder="No date" disabled={!task.trim()} /></Field>
        </div>
      </div>
      <ModalFooter>
        <Button variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>Cancel</Button>
        <Button onClick={save} loading={busy} disabled={!picked.length || (allOn && !task.trim())} title={allOn && !task.trim() ? 'They are already on the ticket: say what they should do' : undefined}>{task.trim() ? 'Give the work' : 'Add to ticket'}{picked.length > 1 ? ` (${picked.length})` : ''}</Button>
      </ModalFooter>
    </Modal>
  )
}

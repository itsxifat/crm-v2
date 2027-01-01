'use client'

import { useState } from 'react'
import toast from 'react-hot-toast'
import { Check, Pencil, Plus, Trash2, UserMinus, UserPlus } from 'lucide-react'
import { Card, CardAction, CardContent, CardHeader, CardTitle } from '@/components/ui/Card'
import ActionMenu from '@/components/ui/ActionMenu'
import Avatar from '@/components/ui/Avatar'
import Button from '@/components/ui/Button'
import DatePicker from '@/components/ui/DatePicker'
import { Input } from '@/components/ui/Input'
import Modal, { ModalFooter } from '@/components/ui/Modal'
import { cn } from '@/lib/utils'
import { dhakaDayKey } from '@/lib/dhakaTime'
import { KIND, LIMITS, TASK } from '@/lib/support/constants'
import { isLate } from './TaskList'
import { day, when } from './bits'
import { call } from './api'

function TaskForm({ initial, label, onSave, onCancel }) {
  const [title, setTitle] = useState(initial?.title ?? '')
  const [due, setDue]     = useState(initial?.dueDate ? dhakaDayKey(new Date(initial.dueDate)) : null)
  const [busy, setBusy]   = useState(false)
  const save = async (e) => {
    e.preventDefault()
    if (!title.trim() || busy) return
    setBusy(true)
    if (!await onSave({ title: title.trim(), dueDate: due })) setBusy(false)
  }
  return (
    <form onSubmit={save} className="mt-2 space-y-2 rounded-lg border border-gray-200/80 bg-gray-50/60 p-2.5">
      <Input autoFocus value={title} maxLength={LIMITS.task} onChange={e => setTitle(e.target.value)} placeholder="What needs doing?" aria-label="What needs doing" />
      <DatePicker value={due} onChange={setDue} placeholder="No due date" />
      <div className="flex justify-end gap-2"><Button size="xs" variant="ghost" onClick={onCancel}>Cancel</Button><Button size="xs" type="submit" loading={busy} disabled={!title.trim()}>{label}</Button></div>
    </form>
  )
}

/** Who works on the ticket and what each of them has to do. */
export default function PeoplePanel({ ticket, onAssign, reload }) {
  const [form, setForm] = useState(null)         // { userId } new work, { task } changing it
  const [away, setAway] = useState(null)         // person being taken off
  const [busy, setBusy] = useState(false)
  const manage = ticket.can.manage

  const run = async (job) => {
    try { await job(); await reload(); return true } catch (err) { toast.error(err.message); return false }
  }
  const patch = (task, body) => run(() => call(`/api/support/tasks/${task.id}`, { method: 'PATCH', body }))

  async function remove() {
    setBusy(true)
    if (await run(() => call(`/api/support/tickets/${ticket.id}/people?userId=${away.userId}`, { method: 'DELETE' }))) setAway(null)
    setBusy(false)
  }

  const openWork = away ? ticket.tasks.filter(t => t.userId === away.userId && t.status !== 'DONE').length : 0
  return (
    <Card>
      <CardHeader>
        <CardTitle>People and work</CardTitle>
        {manage && <CardAction><Button size="xs" variant="outline" onClick={onAssign}><UserPlus /> Assign</Button></CardAction>}
      </CardHeader>
      <CardContent>
        {!ticket.people.length && <p className="text-sm text-muted-foreground">Nobody is on this ticket yet.{manage ? ' Assign employees, freelancers, agencies or suppliers.' : ''}</p>}
        <ul className="space-y-4">
          {ticket.people.map(p => {
            const tasks = ticket.tasks.filter(t => t.userId === p.userId)
            return (
              <li key={p.userId}>
                <div className="flex items-center gap-2.5">
                  <Avatar name={p.name} src={p.avatar} size="sm" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-gray-900">{p.name}{p.me && <span className="font-normal text-muted-foreground"> (you)</span>}</p>
                    <p className="truncate text-xs text-muted-foreground">{KIND[p.kind]?.label}{!p.active ? ' · no longer has access' : !p.joined ? ' · has not signed in yet' : p.seenAt && !p.me ? ` · seen ${when(p.seenAt)}` : !p.seenAt && !p.me ? ' · not opened yet' : ''}</p>
                  </div>
                  {manage && <ActionMenu items={[{ label: 'Give work', icon: Plus, onClick: () => setForm({ userId: p.userId }) }, { label: 'Take off the ticket', icon: UserMinus, danger: true, onClick: () => setAway(p) }]} />}
                </div>
                {tasks.length > 0 && (
                  <ul className="mt-2 space-y-1">
                    {tasks.map(t => form?.task === t.id ? (
                      <li key={t.id}><TaskForm initial={t} label="Save" onCancel={() => setForm(null)} onSave={async (body) => { const ok = await patch(t, body); if (ok) setForm(null); return ok }} /></li>
                    ) : (
                      <li key={t.id} className="group flex items-start gap-2 rounded-lg px-1.5 py-1.5 hover:bg-gray-50">
                        <button type="button" disabled={!(p.me || manage)} onClick={() => patch(t, { status: t.status === 'DONE' ? 'TODO' : 'DONE' })} aria-label={t.status === 'DONE' ? `Put back: ${t.title}` : `Mark done: ${t.title}`}
                          className={cn('mt-0.5 flex size-[18px] shrink-0 items-center justify-center rounded-md border transition-colors disabled:cursor-default', t.status === 'DONE' ? 'border-emerald-600 bg-emerald-600 text-white' : 'border-gray-300 enabled:hover:border-gray-900')}>
                          {t.status === 'DONE' && <Check className="size-3" />}
                        </button>
                        <div className="min-w-0 flex-1">
                          <p className={cn('break-words text-[13px] leading-5', t.status === 'DONE' ? 'text-gray-400 line-through' : 'text-gray-900')}>{t.title}</p>
                          <p className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
                            <span className={cn(isLate(t) && 'font-medium text-red-600')}>{t.status === 'DONE' ? `Done ${day(t.doneAt)}` : t.dueDate ? `${isLate(t) ? 'Was due' : 'Due'} ${day(t.dueDate)}` : 'No due date'}</span>
                            {t.status === 'IN_PROGRESS' && <span className="text-amber-700">{TASK.IN_PROGRESS.label}</span>}
                            {t.status === 'TODO' && p.me && <button type="button" onClick={() => patch(t, { status: 'IN_PROGRESS' })} className="font-medium text-gray-900 underline-offset-2 hover:underline">Start</button>}
                          </p>
                        </div>
                        {manage && <ActionMenu items={[{ label: 'Change', icon: Pencil, onClick: () => setForm({ task: t.id }) }, { label: 'Delete', icon: Trash2, danger: true, onClick: () => run(() => call(`/api/support/tasks/${t.id}`, { method: 'DELETE' })) }]} />}
                      </li>
                    ))}
                  </ul>
                )}
                {form?.userId === p.userId && <TaskForm label="Give work" onCancel={() => setForm(null)} onSave={async (body) => { const ok = await run(() => call(`/api/support/tickets/${ticket.id}/tasks`, { method: 'POST', body: { userId: p.userId, ...body } })); if (ok) setForm(null); return ok }} />}
              </li>
            )
          })}
        </ul>
      </CardContent>

      <Modal open={!!away} onOpenChange={(v) => !v && !busy && setAway(null)} size="sm" title={`Take ${away?.name ?? ''} off this ticket?`}>
        <p className="text-sm text-gray-600">They can no longer read or answer it{openWork ? `, and their ${openWork} unfinished task${openWork === 1 ? ' is' : 's are'} deleted` : ''}. What they wrote stays.</p>
        <ModalFooter><Button variant="outline" onClick={() => setAway(null)} disabled={busy}>Cancel</Button><Button variant="destructive" onClick={remove} loading={busy}>Take off</Button></ModalFooter>
      </Modal>
    </Card>
  )
}

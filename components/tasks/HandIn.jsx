'use client'

import { useState } from 'react'
import toast from 'react-hot-toast'
import { Link2, Send, X } from 'lucide-react'
import Button from '@/components/ui/Button'
import DatePicker from '@/components/ui/DatePicker'
import { Field, Input, Textarea } from '@/components/ui/Input'
import Modal, { ModalFooter } from '@/components/ui/Modal'
import { AttachButton, PickedFiles, addFiles, eventFiles } from '@/components/support/Files'
import { cn } from '@/lib/utils'
import { LIMITS } from '@/lib/tasks/constants'
import { Stars, fullDue } from './bits'
import { send } from './api'

/** Where the finished work is handed in: what was done, links, files. */
export function HandIn({ task, onDone }) {
  const [note, setNote]   = useState('')
  const [links, setLinks] = useState([])
  const [files, setFiles] = useState([])
  const [busy, setBusy]   = useState(null)
  const [over, setOver]   = useState(false)
  const saving = busy !== null, take = (f) => setFiles(l => addFiles(l, f))
  const empty = !note.trim() && !files.length && !links.some(l => l.trim())
  const left = task.checklist.filter(c => !c.done).length

  async function go() {
    if (left && !window.confirm(`${left} ${left === 1 ? 'step is' : 'steps are'} not ticked yet. Hand in anyway?`)) return
    setBusy(0)
    try {
      const { data } = await send(`/api/work/${task.id}`, 'POST', { action: 'submit', note, links: links.filter(l => l.trim()) }, files, setBusy)
      toast.success(task.can.self ? 'Done' : `Handed in. ${task.reviewer?.name ?? 'Your manager'} checks it now`)
      onDone(data)
    } catch (err) { toast.error(err.message) } finally { setBusy(null) }
  }
  return (
    <div onDragOver={(e) => { if (e.dataTransfer?.types?.includes('Files')) { e.preventDefault(); setOver(true) } }} onDragLeave={() => setOver(false)}
      onDrop={(e) => { const f = eventFiles(e); setOver(false); if (f.length) { e.preventDefault(); take(f) } }}>
      <div className={cn('rounded-xl border bg-white shadow-xs transition-[border-color,box-shadow] focus-within:border-ring focus-within:ring-[3px] focus-within:ring-ring/30', over ? 'border-gray-900 ring-[3px] ring-ring/30' : 'border-input')}>
        <textarea value={note} onChange={e => setNote(e.target.value)} maxLength={LIMITS.note} rows={3} disabled={saving} aria-label="What you did" placeholder="What did you do? Add files or links to the result."
          onPaste={(e) => { const f = eventFiles(e); if (f.length) { e.preventDefault(); take(f) } }}
          className="block min-h-[84px] w-full resize-y border-0 bg-transparent px-3.5 py-3 text-sm leading-relaxed text-gray-900 outline-none placeholder:text-gray-400 focus:ring-0" />
        {(links.length > 0 || files.length > 0) && (
          <div className="space-y-2 px-3 pb-2">
            {links.map((l, i) => (
              <div key={i} className="flex items-center gap-2">
                <Input value={l} autoFocus type="url" inputMode="url" placeholder="https://" aria-label={`Link ${i + 1}`} disabled={saving} onChange={e => setLinks(x => x.map((v, n) => (n === i ? e.target.value : v)))} />
                <Button variant="ghost" size="icon-sm" aria-label="Remove link" onClick={() => setLinks(x => x.filter((_, n) => n !== i))}><X /></Button>
              </div>
            ))}
            <PickedFiles files={files} disabled={saving} onRemove={i => setFiles(l => l.filter((_, n) => n !== i))} />
          </div>
        )}
        <div className="flex flex-wrap items-center gap-1 border-t border-gray-100 px-2 py-2">
          <AttachButton disabled={saving} onFiles={take} />
          <Button variant="ghost" size="sm" className="h-8 px-2 text-gray-600" disabled={saving || links.length >= LIMITS.links} onClick={() => setLinks(l => [...l, ''])}><Link2 /> Add a link</Button>
          <Button size="sm" className="ml-auto" onClick={go} loading={saving} disabled={empty}>{!saving && <Send />}{saving ? (files.length && busy < 1 ? `Uploading ${Math.round(busy * 100)}%` : 'Handing in') : task.can.self ? 'Finish' : 'Hand in'}</Button>
        </div>
      </div>
    </div>
  )
}

/** The giver's answer to a hand-in: done with stars, or back with what is missing. */
export function Review({ task, run, busy }) {
  const [rating, setRating] = useState(null)
  const [note, setNote]     = useState('')
  const [back, setBack]     = useState(false)
  const [day, setDay]       = useState(null)
  const passed = task.due && new Date(task.due) < new Date()
  return (
    <div className="space-y-4">
      {!back && <Stars value={rating} onChange={setRating} disabled={busy} />}
      <Textarea rows={3} value={note} maxLength={LIMITS.note} disabled={busy} onChange={e => setNote(e.target.value)} aria-label={back ? 'What is missing' : 'Note'} placeholder={back ? 'What is missing or wrong?' : 'A word about the work (optional)'} />
      {back && (
        <Field label="New deadline" hint={day ? undefined : passed ? 'Without one they have until the end of tomorrow.' : `Without one it stays ${fullDue(task.due, task.dueHasTime)}.`} className="sm:max-w-xs"><DatePicker value={day} onChange={setDay} placeholder="Leave as it is" /></Field>
      )}
      <div className="flex flex-wrap gap-2">
        {back ? <>
          <Button onClick={() => run({ action: 'review', decision: 'RETURN', note, due: day }, 'Sent back')} loading={busy} disabled={!note.trim()}>Send back</Button>
          <Button variant="outline" onClick={() => setBack(false)} disabled={busy}>Cancel</Button>
        </> : <>
          <Button onClick={() => run({ action: 'review', decision: 'APPROVE', rating, note }, 'Marked as done')} loading={busy} disabled={!rating} title={rating ? undefined : 'Give it stars first'}>Accept the work</Button>
          <Button variant="outline" onClick={() => setBack(true)} disabled={busy}>Send back</Button>
        </>}
      </div>
    </div>
  )
}

/** One short question before an action: a reason, and a new day when `day` is set. */
export function AskDialog({ ask, onClose, run, busy }) {
  const [text, setText] = useState('')
  const [day, setDay]   = useState(null)
  const close = () => { setText(''); setDay(null); onClose() }
  if (!ask) return null
  return (
    <Modal open onOpenChange={(v) => !v && !busy && close()} title={ask.title} description={ask.description} size="md">
      <div className="space-y-4">
        {ask.day && <Field label={ask.day}><DatePicker value={day} onChange={setDay} placeholder="Pick a day" /></Field>}
        <Field label={ask.label} htmlFor="ask-text"><Textarea id="ask-text" rows={3} value={text} maxLength={LIMITS.reason} onChange={e => setText(e.target.value)} placeholder={ask.placeholder} /></Field>
      </div>
      <ModalFooter>
        <Button variant="outline" onClick={close} disabled={busy}>Cancel</Button>
        <Button variant={ask.danger ? 'destructive' : 'default'} loading={busy} disabled={(ask.required && !text.trim()) || (ask.day && !day)} onClick={async () => { if (await run({ ...ask.body, [ask.field ?? 'reason']: text, ...(ask.day ? { due: day } : {}) }, ask.said)) close() }}>{ask.button}</Button>
      </ModalFooter>
    </Modal>
  )
}

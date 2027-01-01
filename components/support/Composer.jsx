'use client'

import { useEffect, useRef, useState } from 'react'
import toast from 'react-hot-toast'
import { Lock, Send } from 'lucide-react'
import Button from '@/components/ui/Button'
import Select from '@/components/ui/Select'
import Tabs from '@/components/ui/Tabs'
import { cn } from '@/lib/utils'
import { LIMITS, STATUS, STATUSES } from '@/lib/support/constants'
import { AttachButton, PickedFiles, addFiles, eventFiles } from './Files'
import { postForm } from './api'

const MAIL_KEY = 'ticket-reply-email'

/**
 * Where a message is written. The customer and partners get text and files; `staff` may
 * also email the reply and say what the ticket's status becomes. `notes` adds team notes.
 *   url      where the form is posted       onSent  called after it was sent
 */
export default function Composer({ url, onSent, notes = false, staff = false, status, canStatus = false, placeholder = 'Write a message…' }) {
  const [kind, setKind]   = useState('MESSAGE')
  const [body, setBody]   = useState('')
  const [files, setFiles] = useState([])
  const [mail, setMail]   = useState(true)
  const [after, setAfter] = useState(null)       // null = what usually follows
  const [sent, setSent]   = useState(null)       // upload progress, null when idle
  const [over, setOver]   = useState(false)
  const area = useRef(null)
  const busy = sent !== null, note = kind === 'NOTE'
  const next = after ?? (status === 'OPEN' ? 'WAITING' : status)

  useEffect(() => { try { setMail(localStorage.getItem(MAIL_KEY) !== '0') } catch { /* private window */ } }, [])
  // Grows with the text.
  useEffect(() => { const a = area.current; if (a) { a.style.height = 'auto'; a.style.height = `${Math.min(a.scrollHeight + 2, 320)}px` } }, [body])

  const take = (list) => setFiles(f => addFiles(f, list))
  const empty = !body.trim() && !files.length

  async function send() {
    if (empty || busy) return
    setSent(0)
    try {
      await postForm(url, {
        body: body.trim(), ...(notes ? { kind } : {}),
        ...(staff && !note ? { email: mail ? '1' : '0', ...(canStatus ? { status: next } : {}) } : {}),
      }, files, setSent)
      setBody(''); setFiles([]); setAfter(null)
      await onSent?.()
    } catch (err) { toast.error(err.message) } finally { setSent(null); area.current?.focus() }
  }

  return (
    <div onDragOver={(e) => { if (e.dataTransfer?.types?.includes('Files')) { e.preventDefault(); setOver(true) } }} onDragLeave={() => setOver(false)}
      onDrop={(e) => { const f = eventFiles(e); setOver(false); if (f.length) { e.preventDefault(); take(f) } }}>
      {notes && (
        <Tabs size="sm" className="mb-2.5" value={kind} onChange={setKind} tabs={[{ value: 'MESSAGE', label: 'Reply to customer' }, { value: 'NOTE', label: 'Team note', icon: Lock }]} />
      )}
      <div className={cn('rounded-xl border bg-white shadow-xs transition-[border-color,box-shadow] focus-within:ring-[3px]',
        over ? 'border-gray-900 ring-[3px] ring-ring/30' : note ? 'border-amber-300 bg-amber-50/40 focus-within:ring-amber-500/20' : 'border-input focus-within:border-ring focus-within:ring-ring/30')}>
        <textarea ref={area} value={body} maxLength={LIMITS.body} rows={3} disabled={busy} aria-label={note ? 'Team note' : 'Message'}
          onChange={e => setBody(e.target.value)}
          onPaste={(e) => { const f = eventFiles(e); if (f.length) { e.preventDefault(); take(f) } }}
          onKeyDown={(e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); send() } }}
          placeholder={note ? 'Only the people working on this ticket will see this…' : placeholder}
          className="block min-h-[84px] w-full resize-none border-0 bg-transparent px-3.5 py-3 text-sm leading-relaxed text-gray-900 outline-none placeholder:text-gray-400 focus:ring-0 disabled:opacity-60" />
        {files.length > 0 && <div className="px-3 pb-2"><PickedFiles files={files} disabled={busy} onRemove={i => setFiles(f => f.filter((_, n) => n !== i))} /></div>}
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-t border-gray-100 px-2 py-2">
          <AttachButton disabled={busy} onFiles={take} />
          {staff && !note && (
            <label className="inline-flex cursor-pointer items-center gap-2 text-[13px] text-gray-600">
              <input type="checkbox" checked={mail} onChange={(e) => { setMail(e.target.checked); try { localStorage.setItem(MAIL_KEY, e.target.checked ? '1' : '0') } catch { /* private window */ } }} className="size-4 rounded border-gray-300 text-gray-900 focus:ring-ring/50" />
              Also send by email
            </label>
          )}
          <div className="ml-auto flex items-center gap-2">
            {staff && canStatus && !note && (
              <span className="flex items-center gap-2 text-[13px] text-muted-foreground">
                <span className="hidden sm:inline">Then</span>
                <Select size="sm" value={next} onChange={v => v && setAfter(v)} options={STATUSES.map(s => ({ value: s, label: STATUS[s].label }))} className="w-44" />
              </span>
            )}
            <Button size="sm" onClick={send} disabled={empty} loading={busy} title="Ctrl + Enter">
              {!busy && <Send />}{busy ? (files.length && sent < 1 ? `Uploading ${Math.round(sent * 100)}%` : 'Sending') : note ? 'Add note' : 'Send'}
            </Button>
          </div>
        </div>
      </div>
    </div>
  )
}

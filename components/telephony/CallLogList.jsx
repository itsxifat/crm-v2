'use client'

/**
 * Calls from the call log (/api/calls), for Call logs, a client's or lead's page and the
 * caller panel. Each call: who it was with, when, how long, who took it, its recording
 * (played here), its notes (added here) and a call-back button.
 *
 *   <CallLogList where={{ clientId }} />          a client's calls
 *   <CallLogList where={{ number }} compact />    the caller panel
 */
import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import toast from 'react-hot-toast'
import {
  PhoneIncoming, PhoneOutgoing, PhoneMissed, PhoneOff, ArrowRightLeft, Play, Square, Download, MessageSquareText,
  Phone, Loader2, Headset,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import { usePhone } from './PhoneProvider'
import ListFilters, { NoMatches } from '@/components/ui/ListFilters'
import { NO_RANGE } from '@/lib/dateRange'

export const mmss = (sec) => `${Math.floor((sec || 0) / 60)}:${String((sec || 0) % 60).padStart(2, '0')}`

function when(d, { long = false } = {}) {
  const t = new Date(d)
  const now = new Date()
  const time = t.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Dhaka' })
  if (t.toDateString() === now.toDateString()) return long ? `Today, ${time}` : time
  const y = new Date(now); y.setDate(now.getDate() - 1)
  if (t.toDateString() === y.toDateString()) return `Yesterday, ${time}`
  const date = t.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', ...(t.getFullYear() !== now.getFullYear() ? { year: 'numeric' } : {}), timeZone: 'Asia/Dhaka' })
  return long ? `${date}, ${time}` : date
}

/** What happened, in words, and the icon for it. */
export function callKind(c) {
  if (c.direction === 'internal') return { icon: ArrowRightLeft, label: c.answered ? 'Internal call' : 'Internal call, not answered', tone: c.answered ? 'text-gray-400' : 'text-amber-500' }
  if (c.direction === 'outbound') return c.answered
    ? { icon: PhoneOutgoing, label: 'Outgoing', tone: 'text-gray-400' }
    : { icon: PhoneOff, label: 'Outgoing, not answered', tone: 'text-amber-500' }
  return c.answered
    ? { icon: PhoneIncoming, label: 'Incoming', tone: 'text-gray-400' }
    : { icon: PhoneMissed, label: 'Missed call', tone: 'text-red-500' }
}

function Notes({ call, onChanged }) {
  const [text, setText] = useState('')
  const [saving, setSaving] = useState(false)
  async function save() {
    if (!text.trim()) return
    setSaving(true)
    try {
      const res = await fetch(`/api/calls/${call.id}/notes`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text }),
      })
      const j = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(j.error || 'Could not save the note')
      setText('')
      onChanged(j.data)
    } catch (err) { toast.error(err.message) }
    finally { setSaving(false) }
  }
  return (
    <div className="space-y-2">
      {call.notes.map(n => (
        <div key={n.id} className="rounded-lg bg-gray-50 px-3 py-2">
          <p className="whitespace-pre-line text-[13px] text-gray-800">{n.text}</p>
          <p className="mt-1 text-[11px] text-muted-foreground">{n.by} · {when(n.at, { long: true })}</p>
        </div>
      ))}
      <div className="flex items-end gap-2">
        <textarea value={text} onChange={e => setText(e.target.value)} rows={2} maxLength={2000}
          placeholder="What was the call about? Next steps…"
          onKeyDown={e => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) save() }}
          className="min-h-[2.5rem] flex-1 resize-y rounded-lg border border-input bg-white px-3 py-2 text-[13px] outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50" />
        <button type="button" onClick={save} disabled={saving || !text.trim()}
          className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-md bg-gray-900 px-3 text-[13px] font-medium text-white hover:bg-gray-800 disabled:opacity-40">
          {saving && <Loader2 className="size-3.5 animate-spin" />} Add note
        </button>
      </div>
    </div>
  )
}

function CallRow({ call, compact, onChanged }) {
  const phone = usePhone()
  const [open, setOpen] = useState(null) // 'recording' | 'notes' | null
  const kind = callKind(call)
  const Icon = kind.icon
  const who = call.contact?.name
    ?? (call.internal ? `Ext ${call.internal.from} → ${call.internal.to}` : call.number ?? 'Unknown number')
  const detail = [
    call.contact && call.number,
    kind.label,
    call.answered ? mmss(call.talkSec) : null,
    call.handledBy ? `by ${call.handledBy.you ? 'you' : call.handledBy.name}` : null,
  ].filter(Boolean)
  const toggle = (what) => setOpen(o => (o === what ? null : what))
  const busy = !!phone?.state?.call

  const actions = (
    <div className="flex shrink-0 items-center gap-0.5">
      {call.recording && (
        call.recording.canPlay ? (
          <button type="button" onClick={() => toggle('recording')} title={open === 'recording' ? 'Stop' : 'Play the recording'}
            aria-label={open === 'recording' ? 'Stop the recording' : 'Play the recording'}
            className={cn('inline-flex size-7 items-center justify-center rounded-md transition-colors',
              open === 'recording' ? 'bg-gray-900 text-white' : 'text-gray-500 hover:bg-gray-100 hover:text-gray-900')}>
            {open === 'recording' ? <Square className="size-3" /> : <Play className="size-3.5" />}
          </button>
        ) : (
          <span title="Recorded. Listening needs the “Listen to call recordings” permission"
            className="inline-flex size-7 items-center justify-center text-gray-300"><Play className="size-3.5" /></span>
        )
      )}
      <button type="button" onClick={() => toggle('notes')} title={call.notes.length ? `${call.notes.length} note${call.notes.length === 1 ? '' : 's'}` : 'Add a note'}
        aria-label="Notes"
        className={cn('inline-flex h-7 items-center gap-1 rounded-md px-1.5 text-xs transition-colors',
          open === 'notes' ? 'bg-gray-900 text-white' : 'text-gray-500 hover:bg-gray-100 hover:text-gray-900')}>
        <MessageSquareText className="size-3.5" />
        {call.notes.length > 0 && <span className="tabular-nums">{call.notes.length}</span>}
      </button>
      {phone && (call.number || call.internal) && (
        <button type="button" disabled={busy} title={busy ? 'Finish the current call first' : 'Call back'} aria-label="Call back"
          onClick={() => phone.callTarget({ type: 'call', id: call.id }, call.contact?.name)}
          className="inline-flex size-7 items-center justify-center rounded-md text-emerald-700 hover:bg-emerald-50 disabled:opacity-40">
          <Phone className="size-3.5" />
        </button>
      )}
    </div>
  )

  return (
    <li className={compact ? 'py-1.5' : 'px-4 py-3'}>
      <div className="flex items-center gap-3">
        <Icon className={cn('shrink-0', compact ? 'size-3.5' : 'size-4', kind.tone)} />
        <div className="min-w-0 flex-1">
          {compact ? (
            <p className="truncate text-[13px] text-gray-900">
              {kind.label}{call.answered ? ` · ${mmss(call.talkSec)}` : ''}
              {call.handledBy && <span className="text-muted-foreground"> · by {call.handledBy.you ? 'you' : call.handledBy.name}</span>}
            </p>
          ) : (
            <>
              <p className="truncate text-sm font-medium text-gray-900">
                {call.contact ? <Link href={call.contact.href} className="hover:underline underline-offset-4">{who}</Link> : who}
                {call.contact?.type === 'lead' && <span className="ml-1.5 text-xs font-normal text-violet-600">Lead</span>}
              </p>
              <p className="truncate text-xs text-muted-foreground">{detail.join(' · ')}</p>
            </>
          )}
          {compact && call.notes[0] && <p className="truncate text-xs text-muted-foreground">“{call.notes[call.notes.length - 1].text}”</p>}
        </div>
        <span className="shrink-0 text-xs text-muted-foreground tabular-nums">{when(call.startedAt, { long: !compact })}</span>
        {actions}
      </div>

      {open === 'recording' && (
        <div className={cn('mt-2 flex items-center gap-2', compact ? '' : 'pl-7')}>
          {/* eslint-disable-next-line jsx-a11y/media-has-caption */}
          <audio controls autoPlay preload="none" src={call.recording.url} className="h-9 min-w-0 flex-1"
            onError={() => toast.error('This recording could not be played (Envo may no longer have it)')} />
          <a href={`${call.recording.url}?download=1`} title="Download" aria-label="Download the recording"
            className="inline-flex size-8 items-center justify-center rounded-md text-gray-500 hover:bg-gray-100 hover:text-gray-900">
            <Download className="size-4" />
          </a>
        </div>
      )}
      {open === 'notes' && (
        <div className={cn('mt-2', compact ? '' : 'pl-7')}>
          <Notes call={call} onChanged={onChanged} />
        </div>
      )}
    </li>
  )
}

/**
 * where: { scope: 'all'|'mine' } | { clientId } | { leadId } | { number }
 * filters: { direction, status, q, from, to } (Call logs)
 */
export default function CallLogList({ where, filters: given, compact = false, limit = 20, emptyText = 'No calls yet', onMeta, reloadKey = 0 }) {
  const [state, setState] = useState({ calls: null, total: 0, page: 1, error: null, loading: true })
  // Without filters from the page, the list brings its own search and dates.
  const own = !given && !compact
  const [q, setQ] = useState('')
  const [range, setRange] = useState(NO_RANGE)
  const filters = given ?? { q, from: range.from, to: range.to }
  const filtered = own && !!(q.trim() || range.from || range.to)
  const key = JSON.stringify({ where, filters, limit, reloadKey })

  const load = useCallback(async (page = 1) => {
    setState(s => ({ ...s, loading: true, error: null }))
    try {
      const qs = new URLSearchParams({ ...where, ...Object.fromEntries(Object.entries(filters).filter(([, v]) => v)), page: String(page), limit: String(limit) })
      const res = await fetch(`/api/calls?${qs}`)
      const j = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(j.error || `Could not load calls (${res.status})`)
      onMeta?.({ canSeeAll: j.data.canSeeAll, hasPhone: j.data.hasPhone, total: j.data.total })
      setState(s => ({ calls: page === 1 ? j.data.calls : [...(s.calls ?? []), ...j.data.calls], total: j.data.total, page, error: null, loading: false }))
    } catch (err) {
      setState(s => ({ ...s, error: err.message, loading: false }))
    }
  }, [key]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { load(1) }, [load])

  const replace = (call) => setState(s => ({ ...s, calls: s.calls.map(c => (c.id === call.id ? call : c)) }))

  const bar = own && (filtered || state.total > 0) && (
    <ListFilters search={q} onSearch={setQ} range={range} onRange={setRange} debounceMs={300} placeholder="Note or number…" className="border-b border-gray-100 px-4 py-3" />
  )

  if (state.error) return <p className={cn('text-sm text-amber-700', compact ? 'px-1.5' : 'px-4 py-6 text-center')}>{state.error}</p>
  if (!state.calls) {
    return <div className={cn('flex items-center gap-2 text-sm text-muted-foreground', compact ? 'px-1.5 py-1' : 'justify-center py-10')}><Loader2 className="size-4 animate-spin" /> Loading calls…</div>
  }
  if (!state.calls.length && filtered) return <div>{bar}<NoMatches onClear={() => { setQ(''); setRange(NO_RANGE) }} /></div>
  if (!state.calls.length) {
    return compact
      ? <p className="px-1.5 text-xs text-muted-foreground">{emptyText}</p>
      : (
        <div className="flex flex-col items-center py-12 text-center">
          <Headset className="size-5 text-gray-300" />
          <p className="mt-2 text-sm text-muted-foreground">{emptyText}</p>
        </div>
      )
  }
  return (
    <div>
      {bar}
      <ul className={compact ? 'divide-y divide-gray-100 px-1.5' : 'divide-y divide-gray-100'}>
        {state.calls.map(c => <CallRow key={c.id} call={c} compact={compact} onChanged={replace} />)}
      </ul>
      {state.calls.length < state.total && (
        <div className={cn('text-center', compact ? 'pt-1' : 'border-t border-gray-100 py-3')}>
          <button type="button" onClick={() => load(state.page + 1)} disabled={state.loading}
            className="inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-[13px] font-medium text-gray-700 hover:bg-gray-100 disabled:opacity-50">
            {state.loading && <Loader2 className="size-3.5 animate-spin" />}
            Show more ({state.total - state.calls.length} more)
          </button>
        </div>
      )}
    </div>
  )
}

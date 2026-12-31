'use client'

/**
 * System → New Year message: one WhatsApp greeting with a picture to customers, leads,
 * employees and freelancers (lib/whatsapp/newYear.js). Super Admin only.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import toast from 'react-hot-toast'
import { PartyPopper, Send, ImageUp, RotateCcw, ChevronDown, ChevronUp, CalendarClock } from 'lucide-react'
import { cn } from '@/lib/utils'
import PageHeader from '@/components/ui/PageHeader'
import Button from '@/components/ui/Button'
import Badge from '@/components/ui/Badge'
import EmptyState from '@/components/ui/EmptyState'
import LoadingSpinner from '@/components/ui/LoadingSpinner'
import Modal, { ModalFooter } from '@/components/ui/Modal'
import { Card, CardHeader, CardTitle, CardAction, CardContent, CardFooter } from '@/components/ui/Card'
import { Input, Field } from '@/components/ui/Input'
import { Bubble } from '@/components/whatsapp/WhatsAppPanel'

const URL_ = '/api/whatsapp/new-year'
const people = (n) => `${n} ${n === 1 ? 'person' : 'people'}`
const fmtWhen = (d) => new Date(d).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit', hour12: true, timeZone: 'Asia/Dhaka' })

const STATUS = {
  QUEUED: ['Waiting', 'warning'], SENDING: ['Sending', 'default'], SENT: ['Sent', 'primary'],
  DELIVERED: ['Delivered', 'teal'], READ: ['Read', 'success'], FAILED: ['Failed', 'danger'],
}
const ORDER = ['QUEUED', 'SENDING', 'SENT', 'DELIVERED', 'READ', 'FAILED']

async function api(url, opts) {
  const res = await fetch(url, opts)
  const j = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(j.error || `Request failed (${res.status})`)
  return j.data
}
const post = (body) => api(URL_, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })

/** "2027-01-01T00:00" is Dhaka time, wherever the browser is. */
const toIso = (local) => new Date(`${local}:00+06:00`).toISOString()
const midnight = (year) => `${year}-01-01T00:00`

function skippedNote(g) {
  return [g.noNumber && `${g.noNumber} without a number`, g.repeated && `${g.repeated} already in another list`, g.stopped && `${g.stopped} stopped business messages`].filter(Boolean).join(', ')
}

function Group({ group, list, on, onToggle, excluded, onExclude }) {
  const [open, setOpen] = useState(false)
  const chosen = list.filter(p => !excluded.has(p.number)).length
  const note = skippedNote(group)
  return (
    <div className="py-3">
      <div className="flex items-center gap-3">
        <input id={`g-${group.id}`} type="checkbox" checked={on} disabled={!list.length} onChange={e => onToggle(e.target.checked)} className="size-4 shrink-0 accent-gray-900" />
        <label htmlFor={`g-${group.id}`} className="min-w-0 flex-1">
          <span className="text-sm font-medium text-gray-900">{group.label}</span>
          {note && <span className="block text-xs text-muted-foreground">{note}</span>}
        </label>
        <span className="text-sm tabular-nums text-gray-700">{on && chosen !== list.length ? `${chosen} of ${list.length}` : list.length}</span>
        <Button variant="ghost" size="icon-xs" disabled={!list.length} onClick={() => setOpen(v => !v)} aria-expanded={open} aria-label={open ? `Hide ${group.label}` : `Show ${group.label}`}>
          {open ? <ChevronUp /> : <ChevronDown />}
        </Button>
      </div>
      {open && (
        <ul className="mt-2 max-h-72 divide-y divide-gray-100 overflow-y-auto rounded-lg border border-gray-200/80">
          {list.map(p => {
            const [label, variant] = STATUS[p.status] ?? []
            return (
              <li key={p.number} className="flex items-center gap-3 px-3 py-2">
                <input type="checkbox" aria-label={`Send to ${p.name ?? p.shown}`} checked={on && !excluded.has(p.number)} disabled={!on} onChange={e => onExclude(p.number, !e.target.checked)} className="size-4 shrink-0 accent-gray-900" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm text-gray-900">{p.name ?? 'No name'}{p.detail && <span className="text-muted-foreground"> · {p.detail}</span>}</span>
                  <span className="block text-xs tabular-nums text-muted-foreground">{p.shown}</span>
                  {p.error && <span className="block text-xs text-red-600">{p.error}</span>}
                </span>
                {label && <Badge variant={variant}>{label}</Badge>}
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}

export default function NewYearPage() {
  const [d, setD] = useState(null)
  const [error, setError] = useState(null)
  const [groups, setGroups] = useState(null)
  const [excluded, setExcluded] = useState(() => new Set())
  const [when, setWhen] = useState(null)      // 'now' | 'at'
  const [at, setAt] = useState('')
  const [testTo, setTestTo] = useState('')
  const [busy, setBusy] = useState(null)
  const [confirm, setConfirm] = useState(false)
  const fileRef = useRef(null)

  const load = useCallback(async () => {
    try {
      const data = await api(URL_)
      setD(data); setError(null)
      setGroups(cur => cur ?? data.groups.map(g => g.id))
      const future = new Date(toIso(midnight(data.year))) > new Date()
      setWhen(cur => cur ?? (future ? 'at' : 'now'))
      setAt(cur => cur || (future ? midnight(data.year) : ''))
    } catch (err) { setError(err.message) }
  }, [])
  useEffect(() => { load() }, [load])

  // Follow the review and the sending while either is going on.
  const moving = d && (d.waiting || d.sent?.counts.QUEUED || d.sent?.counts.SENDING || d.sent?.counts.SENT)
  useEffect(() => {
    if (!moving) return
    const t = setInterval(load, 15_000)
    return () => clearInterval(t)
  }, [moving, load])

  const byGroup = useMemo(() => Object.fromEntries((d?.groups ?? []).map(g => [g.id, d.people.filter(p => p.group === g.id)])), [d])
  if (error && !d) return <EmptyState icon={PartyPopper} title="Could not load the New Year message" description={error} action={<Button variant="outline" onClick={load}>Try again</Button>} />
  if (!d || !groups) return <LoadingSpinner className="py-24" />

  const todo = d.people.filter(p => groups.includes(p.group) && !excluded.has(p.number) && (!p.status || p.status === 'FAILED'))
  const scheduled = when === 'at'
  const atOk = !scheduled || (at && new Date(toIso(at)) > new Date())
  const canSend = !d.problem && d.image && todo.length > 0 && atOk && (scheduled || !d.waiting)
  const waitingRows = d.sent?.counts.QUEUED ?? 0
  const reached = d.sent ? d.sent.total - waitingRows - (d.sent.counts.SENDING ?? 0) - (d.sent.counts.FAILED ?? 0) : 0

  async function run(name, fn) {
    setBusy(name)
    try { await fn(); await load() } catch (err) { toast.error(err.message) } finally { setBusy(null) }
  }
  const upload = (file) => file && run('image', async () => {
    const body = new FormData()
    body.set('file', file)
    await api(`${URL_}/image`, { method: 'POST', body })
    toast.success('Picture changed')
  })
  const send = () => run('send', async () => {
    const out = await post({ action: 'send', groups, exclude: [...excluded], at: scheduled ? toIso(at) : null })
    setConfirm(false)
    toast.success(scheduled ? `Scheduled for ${people(out.queued)}` : `Sending to ${people(out.queued)}`)
  })

  const badge = d.status === 'APPROVED' ? <Badge variant="success" dot>Approved by Meta</Badge>
    : d.waiting ? <Badge variant="warning" dot>In review at Meta</Badge> : <Badge variant="danger" dot>Not ready</Badge>

  return (
    <div className="space-y-6">
      <PageHeader title="New Year message" description={`WhatsApp greeting for ${d.year}`} />

      {d.problem && <p className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">{d.problem}</p>}

      {d.sent && (
        <Card>
          <CardHeader>
            <CardTitle>{waitingRows && d.sent.scheduledFor ? `Goes out on ${fmtWhen(d.sent.scheduledFor)}` : `Sent to ${people(reached)}`}</CardTitle>
            {waitingRows > 0 && (
              <CardAction>
                <Button variant="outline" size="sm" loading={busy === 'cancel'} onClick={() => run('cancel', async () => {
                  const out = await post({ action: 'cancel' })
                  toast.success(`Cancelled for ${people(out.cancelled)}`)
                })}>Cancel {waitingRows} waiting</Button>
              </CardAction>
            )}
          </CardHeader>
          <CardContent>
            <dl className="flex flex-wrap gap-x-8 gap-y-3">
              {ORDER.filter(k => d.sent.counts[k]).map(k => (
                <div key={k}><dt className="text-xs text-muted-foreground">{STATUS[k][0]}</dt><dd className="text-lg font-semibold tabular-nums text-gray-900">{d.sent.counts[k]}</dd></div>
              ))}
            </dl>
          </CardContent>
        </Card>
      )}

      <div className="grid items-start gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader><CardTitle>Message</CardTitle><CardAction>{badge}</CardAction></CardHeader>
          <CardContent className="space-y-4">
            <Bubble text={d.text} image={d.image?.url} />
            <div className="flex flex-wrap items-center gap-2">
              <input ref={fileRef} type="file" accept="image/jpeg,image/png" className="hidden" onChange={e => { upload(e.target.files?.[0]); e.target.value = '' }} />
              <Button variant="outline" size="sm" loading={busy === 'image'} onClick={() => fileRef.current?.click()}>{busy !== 'image' && <ImageUp />} {d.image ? 'Use another picture' : 'Add a picture'}</Button>
              {d.image?.custom && (
                <Button variant="ghost" size="sm" onClick={() => run('reset', () => api(`${URL_}/image`, { method: 'DELETE' }))}><RotateCcw /> Remove it</Button>
              )}
              <span className="text-xs text-muted-foreground">JPG or PNG, 1200 × 628 fits best</span>
            </div>
            <form className="flex items-end gap-2 border-t border-gray-100 pt-4" onSubmit={e => {
              e.preventDefault()
              run('test', async () => { const out = await post({ action: 'test', to: testTo }); toast.success(`Test sent to ${out.number}`) })
            }}>
              <Field label="Send a test" htmlFor="ny-test" hint={d.waiting ? 'Possible once Meta approves the message' : undefined} className="flex-1">
                <Input id="ny-test" type="tel" value={testTo} onChange={e => setTestTo(e.target.value)} placeholder="01712345678" disabled={d.waiting || !!d.problem} />
              </Field>
              <Button type="submit" variant="outline" className={cn(d.waiting && 'mb-6')} loading={busy === 'test'} disabled={d.waiting || !!d.problem || !testTo.trim() || !d.image}>Send test</Button>
            </form>
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle>Send to</CardTitle></CardHeader>
          <CardContent>
            <div className="-mt-3 divide-y divide-gray-100">
              {d.groups.map(g => (
                <Group key={g.id} group={g} list={byGroup[g.id]} on={groups.includes(g.id) && byGroup[g.id].length > 0}
                  onToggle={on => setGroups(cur => (on ? [...cur, g.id] : cur.filter(x => x !== g.id)))}
                  excluded={excluded} onExclude={(n, out) => setExcluded(cur => { const s = new Set(cur); if (out) s.add(n); else s.delete(n); return s })} />
              ))}
            </div>
            <fieldset className="space-y-3 border-t border-gray-100 pt-4">
              <legend className="sr-only">When to send</legend>
              <label className="flex items-center gap-3 text-sm text-gray-900">
                <input type="radio" name="when" checked={!scheduled} onChange={() => setWhen('now')} className="size-4 accent-gray-900" /> Now
              </label>
              <div className="flex flex-wrap items-center gap-3">
                <label className="flex items-center gap-3 text-sm text-gray-900">
                  <input type="radio" name="when" checked={scheduled} onChange={() => setWhen('at')} className="size-4 accent-gray-900" /> At
                </label>
                <Input type="datetime-local" aria-label="Date and time, Dhaka" value={at} onChange={e => { setAt(e.target.value); setWhen('at') }} className="w-auto" />
                <span className="text-xs text-muted-foreground">Dhaka time</span>
              </div>
            </fieldset>
          </CardContent>
          <CardFooter className="flex-col items-stretch gap-2">
            <Button disabled={!canSend || !!busy} onClick={() => setConfirm(true)}>{scheduled ? <CalendarClock /> : <Send />} {scheduled ? 'Schedule' : 'Send'} for {people(todo.length)}</Button>
            {!d.problem && d.waiting && (
              <p className="text-xs text-muted-foreground">{scheduled ? 'If Meta is still reviewing at that time, it goes out as soon as it is approved.' : 'Meta is still reviewing the message. Choose a time to have it go out once approved.'}</p>
            )}
            {scheduled && !atOk && <p className="text-xs text-red-600">Choose a time that has not passed.</p>}
          </CardFooter>
        </Card>
      </div>

      <Modal open={confirm} onOpenChange={o => { if (!busy) setConfirm(o) }} size="sm"
        title={`${scheduled ? 'Schedule' : 'Send'} for ${people(todo.length)}?`}
        description={scheduled && at && atOk ? `It goes out on ${fmtWhen(toIso(at))}. You can cancel until then.` : 'It goes out now and cannot be taken back.'}>
        <ModalFooter>
          <Button variant="outline" onClick={() => setConfirm(false)} disabled={!!busy}>Not yet</Button>
          <Button onClick={send} loading={busy === 'send'}>{scheduled ? 'Schedule' : 'Send now'}</Button>
        </ModalFooter>
      </Modal>
    </div>
  )
}

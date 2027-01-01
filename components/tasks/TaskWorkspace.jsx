'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import toast from 'react-hot-toast'
import { AlertTriangle, CalendarClock, Check, CircleSlash, Clock, EyeOff, Pencil, Play, Plus, RotateCcw, Trash2, Undo2, X } from 'lucide-react'
import { format } from 'date-fns'
import { Card, CardAction, CardContent, CardHeader, CardTitle } from '@/components/ui/Card'
import ActionMenu from '@/components/ui/ActionMenu'
import Avatar from '@/components/ui/Avatar'
import Badge from '@/components/ui/Badge'
import Button from '@/components/ui/Button'
import DatePicker from '@/components/ui/DatePicker'
import EmptyState from '@/components/ui/EmptyState'
import { Input } from '@/components/ui/Input'
import { PageLoader } from '@/components/ui/LoadingSpinner'
import PageHeader from '@/components/ui/PageHeader'
import { SentFiles } from '@/components/support/Files'
import { cn } from '@/lib/utils'
import { formatMoney } from '@/lib/currencies'
import { dhakaDayKey } from '@/lib/dhakaTime'
import { LIMITS, SHARE, SHARE_FIELDS, STATUS, isOpen } from '@/lib/tasks/constants'
import { PARTS } from '@/lib/tasks/score'
import { AskDialog, HandIn, Review } from './HandIn'
import TaskForm from './TaskForm'
import { Person, PriorityBadge, Score, Stars, StateBadge, Text, dueWords, fullDue, humanize, startDay, when } from './bits'
import { call, useLive } from './api'

const BASE = '/admin/tasks', FILES = '/api/work/files'
const Row = ({ label, children }) => <div className="flex items-start justify-between gap-4 text-[13px]"><dt className="shrink-0 text-muted-foreground">{label}</dt><dd className="min-w-0 text-right text-gray-900">{children}</dd></div>
const date = (d) => (d ? format(new Date(d), 'd MMM yyyy') : '')

/** One hand-in with its answer. */
function Submission({ s, n, total }) {
  const back = s.review?.decision === 'RETURN'
  return (
    <li className="space-y-3 px-5 py-4">
      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[13px]">
        <Avatar name={s.by.name} src={s.by.avatar} size="xs" />
        <span className="font-medium text-gray-900">{s.by.me ? 'You' : s.by.name}</span>
        <span className="text-muted-foreground">{total > 1 ? `handed in (${n} of ${total})` : 'handed in'} {when(s.at)}</span>
        {s.dueAt && (s.lateDays ? <Badge variant="danger">{s.lateDays === 1 ? '1 day late' : `${s.lateDays} days late`}</Badge> : <Badge variant="success">On time</Badge>)}
      </div>
      {s.note && <Text>{s.note}</Text>}
      {s.links.length > 0 && <ul className="space-y-1">{s.links.map(l => <li key={l}><a href={l} target="_blank" rel="noopener noreferrer" className="break-all text-sm text-brand underline underline-offset-2">{l}</a></li>)}</ul>}
      <SentFiles files={s.files} base={FILES} />
      {!s.note && !s.links.length && !s.files.length && <p className="text-[13px] text-muted-foreground">Nothing was added.</p>}
      {s.review && (
        <div className={cn('rounded-lg border px-3.5 py-3', back ? 'border-orange-200 bg-orange-50/50' : 'border-gray-200/80 bg-gray-50/60')}>
          <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px]"><span className="font-medium text-gray-900">{s.review.by.me ? 'You' : s.review.by.name}</span><span className="text-muted-foreground">{back ? 'sent it back' : 'accepted it'} {when(s.review.at)}</span>{s.review.rating && <Stars value={s.review.rating} />}</p>
          {s.review.note && <Text className="mt-1.5">{s.review.note}</Text>}
        </div>
      )}
    </li>
  )
}

function Steps({ task, run, busy }) {
  if (!task.checklist.length) return null
  const may = (task.can.work && isOpen(task)) || task.can.manage, done = task.checklist.filter(c => c.done).length
  return (
    <div>
      <p className="mb-1.5 text-[13px] font-medium text-gray-900">Steps <span className="font-normal tabular-nums text-muted-foreground">{done} of {task.checklist.length}</span></p>
      <ul>
        {task.checklist.map(c => (
          <li key={c.id}>
            <label className={cn('flex items-start gap-2.5 rounded-md py-1.5 text-sm', may && 'cursor-pointer')}>
              <input type="checkbox" checked={c.done} disabled={!may || busy} onChange={e => run({ action: 'check', id: c.id, done: e.target.checked })} className="mt-0.5 size-4 shrink-0 rounded border-gray-300 text-gray-900 focus:ring-ring/50" />
              <span className={cn(c.done ? 'text-gray-400 line-through' : 'text-gray-900')}>{c.text}</span>
            </label>
          </li>
        ))}
      </ul>
    </div>
  )
}

/** What the task lets this person see of its project. */
function ProjectCard({ task, onEdit }) {
  const p = task.project, s = task.share
  if (!p) return null
  const shared = s && (s.level === 'CHOSEN' ? s.fields.map(f => SHARE_FIELDS[f]?.label.toLowerCase()).join(', ') : SHARE[s.level].label.toLowerCase())
  return (
    <Card>
      <CardHeader><CardTitle>Project</CardTitle>{p.open && p.id && <CardAction><Link href={`/admin/projects/${p.id}`} className="text-[13px] font-medium text-gray-900 underline-offset-4 hover:underline">Open project</Link></CardAction>}</CardHeader>
      <CardContent className="space-y-3">
        <dl className="space-y-2.5">
          {p.name && <Row label="Name"><span className="font-medium">{p.name}</span>{p.code && <span className="block text-xs text-muted-foreground">{p.code}</span>}</Row>}
          {p.client && <Row label="Customer">{p.client}</Row>}
          {p.status && <Row label="Status">{humanize(p.status)}</Row>}
          {p.startDate && <Row label="Started">{date(p.startDate)}</Row>}
          {p.deadline && <Row label="Deadline">{date(p.deadline)}</Row>}
          {p.value ? <Row label="Value">{formatMoney(p.value, p.currency)}</Row> : null}
          {p.team?.length > 0 && <Row label="People">{p.team.map(x => `${x.name}${x.lead ? ' (manager)' : ''}`).join(', ')}</Row>}
          {p.files && <Row label="Files"><a href={p.files} target="_blank" rel="noopener noreferrer" className="text-brand underline underline-offset-2">Open files</a></Row>}
        </dl>
        {p.description && <div><p className="mb-1 text-[13px] text-muted-foreground">Description</p><Text className="max-h-60 overflow-y-auto text-[13px]">{p.description}</Text></div>}
        {p.brief && <div><p className="mb-1 text-[13px] text-muted-foreground">Brief</p><Text className="max-h-60 overflow-y-auto text-[13px]">{p.brief}</Text></div>}
        {p.milestones?.length > 0 && <div><p className="mb-1 text-[13px] text-muted-foreground">Milestones</p><ul className="space-y-1 text-[13px]">{p.milestones.map((m, i) => <li key={i} className="flex justify-between gap-3"><span className={cn(m.done ? 'text-gray-400 line-through' : 'text-gray-900')}>{m.title}</span><span className="shrink-0 text-muted-foreground">{date(m.dueDate)}</span></li>)}</ul></div>}
        {s && (
          <p className="flex items-start gap-2 border-t border-gray-100 pt-3 text-xs text-muted-foreground">
            <EyeOff className="mt-px size-3.5 shrink-0" />
            <span>{task.person ? task.person.name : 'Whoever does it'} sees: {shared}. <button type="button" onClick={onEdit} className="font-medium text-gray-900 underline-offset-4 hover:underline">Change</button></span>
          </p>
        )}
      </CardContent>
    </Card>
  )
}

function Hours({ task, setData }) {
  const [open, setOpen] = useState(false), [busy, setBusy] = useState(false)
  const [v, setV] = useState({ hours: '', date: dhakaDayKey(), description: '' })
  async function go(url, opt, after) {
    setBusy(true)
    try { setData(await call(url, opt)); after?.() } catch (err) { toast.error(err.message) } finally { setBusy(false) }
  }
  if (!task.can.work && !task.timesheets.length) return null
  return (
    <Card>
      <CardHeader><CardTitle>Time spent <span className="font-normal text-muted-foreground">{task.hours} h{task.estimatedHours ? ` of ${task.estimatedHours} h planned` : ''}</span></CardTitle>{task.can.work && !open && <CardAction><Button variant="ghost" size="xs" onClick={() => setOpen(true)}><Plus /> Add</Button></CardAction>}</CardHeader>
      {(open || task.timesheets.length > 0) && (
        <CardContent className="space-y-3">
          {open && (
            <div className="space-y-2">
              <div className="grid grid-cols-[5rem_1fr] gap-2"><Input type="number" min="0" max="24" step="0.25" inputMode="decimal" aria-label="Hours" placeholder="Hours" value={v.hours} onChange={e => setV(x => ({ ...x, hours: e.target.value }))} /><DatePicker value={v.date} onChange={d => setV(x => ({ ...x, date: d }))} clearable={false} /></div>
              <Input aria-label="What for" placeholder="What for (optional)" value={v.description} onChange={e => setV(x => ({ ...x, description: e.target.value }))} />
              <div className="flex gap-2"><Button size="sm" loading={busy} disabled={!Number(v.hours)} onClick={() => go(`/api/work/${task.id}/hours`, { method: 'POST', body: v }, () => { setOpen(false); setV(x => ({ ...x, hours: '', description: '' })) })}>Add time</Button><Button size="sm" variant="outline" onClick={() => setOpen(false)}>Cancel</Button></div>
            </div>
          )}
          {task.timesheets.length > 0 && <ul className="space-y-1.5 text-[13px]">{task.timesheets.map(h => <li key={h.id} className="group flex items-start justify-between gap-3"><span className="min-w-0 text-gray-900"><span className="tabular-nums">{h.hours} h</span>{h.description && <span className="text-muted-foreground"> · {h.description}</span>}</span><span className="flex shrink-0 items-center gap-1 text-muted-foreground">{date(h.date)}{task.can.work && <button type="button" disabled={busy} aria-label="Remove this entry" onClick={() => go(`/api/work/${task.id}/hours?entry=${h.id}`, { method: 'DELETE' })} className="rounded p-0.5 text-gray-400 hover:bg-gray-100 hover:text-gray-900"><X className="size-3.5" /></button>}</span></li>)}</ul>}
        </CardContent>
      )}
    </Card>
  )
}

function Comments({ task, setData }) {
  const [text, setText] = useState(''), [busy, setBusy] = useState(false)
  async function add() {
    if (!text.trim() || busy) return
    setBusy(true)
    try { setData(await call(`/api/work/${task.id}/comments`, { method: 'POST', body: { content: text } })); setText('') } catch (err) { toast.error(err.message) } finally { setBusy(false) }
  }
  return (
    <Card>
      <CardHeader><CardTitle>Comments</CardTitle></CardHeader>
      <CardContent className="space-y-4">
        {task.comments.map(c => (
          <div key={c.id} className="flex gap-3">
            <Avatar name={c.name} src={c.avatar} size="sm" />
            <div className="min-w-0 flex-1"><p className="text-[13px]"><span className="font-medium text-gray-900">{c.mine ? 'You' : c.name}</span> <span className="text-muted-foreground">{when(c.at)}</span></p><Text className="mt-0.5">{c.content}</Text></div>
          </div>
        ))}
        <div className="flex items-end gap-2">
          <textarea value={text} rows={1} maxLength={LIMITS.note} aria-label="Write a comment" placeholder="Ask or say something…" onChange={e => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); add() } }}
            className="min-h-9 flex-1 resize-y rounded-lg border border-input bg-white px-3 py-1.5 text-sm shadow-xs outline-none placeholder:text-gray-400 focus:border-ring focus:ring-[3px] focus:ring-ring/30" />
          <Button variant="outline" onClick={add} loading={busy} disabled={!text.trim()}>Send</Button>
        </div>
      </CardContent>
    </Card>
  )
}

/** One task, for the person doing it, the one who checks it, and managers. */
export default function TaskWorkspace({ id }) {
  const router = useRouter()
  const { data, error, reload, setData } = useLive(`/api/work/${id}`, { every: 30_000 })
  const [busy, setBusy] = useState(false)
  const [form, setForm] = useState(false)
  const [ask, setAsk]   = useState(null)
  const title = data?.data?.title
  useEffect(() => { if (title) document.title = title }, [title])

  if (error && !data) return <Card><EmptyState icon={AlertTriangle} title={error.message} description={error.status === 404 ? 'It was deleted, or it is not yours to see.' : undefined} action={<Button variant="outline" size="sm" href={BASE}>Back to tasks</Button>} /></Card>
  if (!data) return <PageLoader />
  const t = data.data, can = t.can, open = isOpen(t), declined = open && t.assignment === 'DECLINED'
  const mine = can.work && open && !declined, asks = t.timeRequest?.state === 'OPEN' && open

  async function run(body, said) {
    setBusy(true)
    try { setData(await call(`/api/work/${id}`, { method: 'POST', body })); if (said) toast.success(said); return true }
    catch (err) { toast.error(err.message); if (err.status === 409) reload(); return false }
    finally { setBusy(false) }
  }
  async function remove() {
    if (!window.confirm(`Delete "${t.title}" with everything handed in on it? This can't be undone.`)) return
    setBusy(true)
    try { await call(`/api/work/${id}`, { method: 'DELETE' }); toast.success('Task deleted'); router.push(BASE) } catch (err) { toast.error(err.message); setBusy(false) }
  }
  const row = { ...t, mine: can.work, declined, asksTime: asks, returned: open && t.submissions.at(-1)?.review?.decision === 'RETURN', isNew: open && t.assignment === 'ASSIGNED' && !!t.person }
  const menu = [
    mine && t.status === 'IN_PROGRESS' && { label: 'Put back to do', icon: Undo2, onClick: () => run({ action: 'pause' }) },
    mine && !can.self && !t.submissions.length && { label: 'Decline', icon: CircleSlash, onClick: () => setAsk({ title: 'Decline this task?', label: 'Why?', placeholder: 'I am on the Rahman site until Thursday', required: true, button: 'Decline', body: { action: 'decline' }, said: 'Declined' }) },
    can.manage && !can.work && (open || t.status === 'IN_REVIEW') && !(t.status === 'IN_REVIEW' && t.person) && { label: 'Mark as done', icon: Check, onClick: () => run({ action: 'finish' }, 'Done') },
    can.manage && !open && t.status !== 'IN_REVIEW' && { label: 'Open again', icon: RotateCcw, onClick: () => run({ action: 'reopen' }, 'Open again') },
    can.manage && t.status !== 'CANCELLED' && t.status !== 'COMPLETED' && { label: 'Cancel task', icon: X, onClick: () => setAsk({ title: 'Cancel this task?', description: t.person && !t.person.me ? `${t.person.name} is told. It does not count in their score.` : undefined, label: 'Why? (optional)', field: 'note', button: 'Cancel task', body: { action: 'cancel' }, said: 'Cancelled' }) },
    can.remove && { label: 'Delete', icon: Trash2, danger: true, onClick: remove },
  ].filter(Boolean)

  return (
    <div className="space-y-6">
      <PageHeader back={BASE} backLabel="Tasks" title={t.title} meta={<><StateBadge row={row} /><PriorityBadge priority={t.priority} /></>}
        description={[t.giver && (can.self ? 'Your own task' : `From ${t.giver.name}`), when(t.createdAt)].filter(Boolean).join(', ')}
        actions={<>
          {mine && t.status === 'TODO' && <Button onClick={() => run({ action: 'start' }, 'Started')} loading={busy}><Play /> {t.assignment === 'ACCEPTED' ? 'Start' : 'Accept and start'}</Button>}
          {can.work && t.status === 'IN_REVIEW' && <Button variant="outline" onClick={() => run({ action: 'withdraw' }, 'Taken back')} loading={busy}><Undo2 /> Take it back</Button>}
          {can.manage && <Button variant="outline" onClick={() => setForm(true)}><Pencil /> Change</Button>}
          {menu.length > 0 && <ActionMenu items={menu} />}
        </>} />

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="min-w-0 space-y-6">
          {declined && can.manage && (
            <div className="rounded-xl border border-red-200 bg-red-50/60 px-4 py-3 text-sm text-gray-900">
              <p><span className="font-medium">{t.person?.name ?? 'The employee'} declined this task.</span> {t.declineReason}</p>
              <Button variant="outline" size="sm" className="mt-2.5" onClick={() => setForm(true)}>Give it to someone else</Button>
            </div>
          )}
          {declined && !can.manage && <p className="rounded-xl border border-gray-200/80 bg-gray-50 px-4 py-3 text-sm text-gray-700">You declined this task. <button type="button" disabled={busy} onClick={() => run({ action: 'accept' }, 'Accepted')} className="font-medium text-gray-900 underline underline-offset-4">Take it after all</button></p>}
          {asks && can.review && (
            <div className="rounded-xl border border-amber-200 bg-amber-50/60 px-4 py-3 text-sm text-gray-900">
              <p><span className="font-medium">{t.person?.name} asks for time until {fullDue(t.timeRequest.due, t.timeRequest.dueHasTime)}.</span> {t.timeRequest.reason}</p>
              <div className="mt-2.5 flex flex-wrap gap-2"><Button size="sm" loading={busy} onClick={() => run({ action: 'answerTime', give: true }, 'New deadline set')}>Give the time</Button><Button size="sm" variant="outline" disabled={busy} onClick={() => setAsk({ title: 'Keep the deadline?', label: 'Why? (optional)', field: 'note', button: 'Keep the deadline', body: { action: 'answerTime', give: false }, said: 'The deadline stays' })}>Keep the deadline</Button></div>
            </div>
          )}

          <Card>
            <CardHeader><CardTitle>What to do</CardTitle></CardHeader>
            <CardContent className="space-y-4">
              {t.description ? <Text>{t.description}</Text> : !t.checklist.length && !t.files.length && <p className="text-sm text-muted-foreground">No more details.{can.manage && <> <button type="button" onClick={() => setForm(true)} className="font-medium text-gray-900 underline-offset-4 hover:underline">Add some</button></>}</p>}
              <Steps task={t} run={run} busy={busy} />
              <SentFiles files={t.files} base={FILES} />
            </CardContent>
          </Card>

          {t.submissions.length > 0 && (
            <Card className="overflow-hidden">
              <CardHeader className="pb-0"><CardTitle>Work handed in</CardTitle></CardHeader>
              <ul className="divide-y divide-gray-100">{[...t.submissions].reverse().map((s, i) => <Submission key={s.id} s={s} n={t.submissions.length - i} total={t.submissions.length} />)}</ul>
            </Card>
          )}
          {t.status === 'IN_REVIEW' && can.review && <Card><CardHeader><CardTitle>Check the work</CardTitle></CardHeader><CardContent><Review task={t} run={run} busy={busy} /></CardContent></Card>}
          {t.status === 'COMPLETED' && can.review && t.person && !t.scoredFrom && (
            <Card><CardHeader><CardTitle>{t.rating ? 'Your stars' : 'How good was it?'}</CardTitle></CardHeader><CardContent><Stars value={t.rating} disabled={busy} onChange={(rating) => rating !== t.rating && run({ action: 'rate', rating }, 'Stars saved')} /></CardContent></Card>
          )}
          {mine && <Card><CardHeader><CardTitle>{can.self ? 'Finish it' : t.submissions.length ? 'Hand it in again' : 'Hand in your work'}</CardTitle></CardHeader><CardContent><HandIn task={t} onDone={(d) => setData({ data: d })} /></CardContent></Card>}
          <Comments task={t} setData={setData} />
        </div>

        <div className="space-y-6">
          <Card>
            <CardHeader><CardTitle>Deadline</CardTitle></CardHeader>
            <CardContent>
              <p className={cn('text-lg font-semibold tracking-tight', t.late ? 'text-red-600' : 'text-gray-900')}>{open ? dueWords(t.due, t.dueHasTime, { late: t.late }) : STATUS[t.status].label}</p>
              <p className="mt-0.5 flex items-center gap-1.5 text-[13px] text-muted-foreground">{t.due ? <><CalendarClock className="size-3.5" /> {fullDue(t.due, t.dueHasTime)}</> : 'No deadline'}</p>
              {t.timeRequest && open && can.work && <p className="mt-2 text-[13px] text-gray-700">{t.timeRequest.state === 'OPEN' ? `You asked for time until ${fullDue(t.timeRequest.due, t.timeRequest.dueHasTime)}.` : t.timeRequest.state === 'REFUSED' ? `More time was not given.${t.timeRequest.note ? ` ${t.timeRequest.note}` : ''}` : 'You got more time.'}</p>}
              {mine && !can.self && t.due && !asks && <Button variant="outline" size="sm" className="mt-3 w-full" onClick={() => setAsk({ title: 'Ask for more time', day: 'Until when?', label: 'Why?', placeholder: 'The pictures came two days late', required: true, button: 'Ask', body: { action: 'askTime' }, said: 'Asked' })}><Clock /> Ask for more time</Button>}
              <dl className="mt-4 space-y-2.5 border-t border-gray-100 pt-4">
                <Row label="Done by">{t.person ? <Person person={t.person} label={t.person.me ? 'You' : undefined} /> : can.manage ? <button type="button" onClick={() => setForm(true)} className="font-medium underline-offset-4 hover:underline">Give it to someone</button> : 'Nobody yet'}</Row>
                {!can.self && t.reviewer && <Row label="Checked by">{t.reviewer.name}</Row>}
                {t.estimatedHours && <Row label="Planned">{t.estimatedHours} h</Row>}
                {t.completedAt && <Row label="Finished">{when(t.completedAt)}</Row>}
                {t.scoredFrom && t.person && <Row label="Score">None, given before {startDay(t.scoredFrom)}</Row>}
                {t.isClientVisible && <Row label="Customer">Sees this task</Row>}
              </dl>
            </CardContent>
          </Card>

          {t.score && (
            <Card>
              <CardHeader><CardTitle>Score for this task</CardTitle>{can.performance && t.person && <CardAction><Link href={`${BASE}/performance/${t.person.me ? 'me' : t.person.employeeId}`} className="text-[13px] font-medium text-gray-900 underline-offset-4 hover:underline">{t.person.me ? 'My score' : 'All their work'}</Link></CardAction>}</CardHeader>
              <CardContent>
                <Score score={t.score.score} big />
                <dl className="mt-3 space-y-1.5">{Object.entries(PARTS).map(([k, p]) => <Row key={k} label={p.label}><span className="tabular-nums">{t.score.parts[k] ?? <span className="text-gray-400">not counted</span>}</span></Row>)}</dl>
              </CardContent>
            </Card>
          )}
          <ProjectCard task={t} onEdit={() => setForm(true)} />
          <Hours task={t} setData={setData} />

          {t.others.length > 0 && (
            <Card>
              <CardHeader><CardTitle>Also given to</CardTitle></CardHeader>
              <CardContent><ul className="space-y-2">{t.others.map(o => <li key={o.id}><Link href={`${BASE}/${o.id}`} className="flex items-center justify-between gap-3 rounded-md hover:underline"><Person person={o.person} />{o.rating ? <Stars value={o.rating} size="size-3.5" /> : <StateBadge row={{ ...o, mine: false }} />}</Link></li>)}</ul></CardContent>
            </Card>
          )}
          {t.log.length > 0 && (
            <Card>
              <CardHeader><CardTitle>What happened</CardTitle></CardHeader>
              <CardContent><ol className="max-h-72 space-y-2.5 overflow-y-auto text-[13px]">{[...t.log].reverse().map((l, i) => <li key={i}><span className="text-gray-900">{l.mine ? 'You' : l.name} {l.text}</span><span className="block text-xs text-muted-foreground">{when(l.at)}</span></li>)}</ol></CardContent>
            </Card>
          )}
        </div>
      </div>
      <AskDialog ask={ask} onClose={() => setAsk(null)} run={run} busy={busy} />
      {can.manage && <TaskForm open={form} onOpenChange={setForm} task={t} can={{ give: can.give && !['COMPLETED', 'CANCELLED'].includes(t.status) }} onSaved={(d) => setData({ data: d })} />}
    </div>
  )
}

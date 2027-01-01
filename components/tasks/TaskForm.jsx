'use client'

import { useEffect, useState } from 'react'
import toast from 'react-hot-toast'
import { ListPlus, X } from 'lucide-react'
import Modal, { ModalFooter } from '@/components/ui/Modal'
import Button from '@/components/ui/Button'
import DatePicker from '@/components/ui/DatePicker'
import { Field, Input, Textarea } from '@/components/ui/Input'
import Select from '@/components/ui/Select'
import { AttachButton, PickedFiles, addFiles, eventFiles } from '@/components/support/Files'
import { DEFAULT_SHARE, LIMITS, PRIORITIES, PRIORITY } from '@/lib/tasks/constants'
import { CheckerPick, PeoplePick, ProjectPick } from './pickers'
import ShareBox from './ShareBox'
import { send } from './api'

const blank = (project, people) => ({ title: '', description: '', steps: [], people: people ?? [], day: null, time: '', priority: 'MEDIUM', hours: '', project: project ?? null, share: DEFAULT_SHARE, checker: null, client: false })
const from = (t) => ({
  title: t.title, description: t.description ?? '', steps: t.checklist.map(c => ({ id: c.id, text: c.text })), people: t.person ? [{ id: t.person.employeeId, name: t.person.name, avatar: t.person.avatar, me: t.person.me }] : [],
  day: t.dueParts.day || null, time: t.dueParts.time, priority: t.priority, hours: t.estimatedHours ?? '', project: t.projectId ? { id: t.projectId, name: t.project?.name ?? 'Project' } : null,
  share: t.share ?? DEFAULT_SHARE, checker: t.reviewer ? { id: t.reviewer.id, name: t.reviewer.name } : null, client: t.isClientVisible,
})

/**
 * Give a task, or change one (`task` is what GET /api/work/:id returned).
 * `project` fixes the project (the project page), `people` are picked from the start (an employee's page). onSaved gets the new tasks or the changed one.
 */
export default function TaskForm({ open, onOpenChange, task = null, project = null, people = null, can, onSaved }) {
  const [v, setV]         = useState(blank(project))
  const [files, setFiles] = useState([])
  const [gone, setGone]   = useState([])           // files of the task to take away
  const [busy, setBusy]   = useState(null)         // upload progress while saving
  const [error, setError] = useState({})
  const set = (k) => (x) => { setV(s => ({ ...s, [k]: x })); setError({}) }
  // eslint-disable-next-line react-hooks/exhaustive-deps -- filled once each time it opens
  useEffect(() => { if (open) { setV(task ? from(task) : blank(project, people)); setFiles([]); setGone([]); setError({}) } }, [open])

  const saving = busy !== null, edit = !!task, give = can?.give
  const self = v.people.length > 0 && v.people.every(p => p.me), toOthers = v.people.some(p => !p.me) || (!v.people.length && give)
  const due = v.day ? (v.time ? `${v.day}T${v.time}` : v.day) : null

  async function save() {
    if (!v.title.trim()) { setError({ title: 'Say what needs doing' }); return }
    const body = {
      title: v.title, description: v.description, checklist: v.steps.filter(s => s.text.trim()), priority: v.priority, estimatedHours: v.hours || null,
      share: v.project ? v.share : undefined, reviewerId: v.checker?.id ?? null, isClientVisible: v.client,
    }
    if (edit) {
      const was = from(task)
      if (due !== (was.day ? (was.time ? `${was.day}T${was.time}` : was.day) : null)) body.due = due
      if ((v.people[0]?.id ?? null) !== (was.people[0]?.id ?? null)) body.assignedEmployeeId = v.people[0]?.id ?? null
      if (v.checker?.id === was.checker?.id) delete body.reviewerId
      if (gone.length) body.removeFiles = gone
    } else Object.assign(body, { due, people: v.people.map(p => p.id), projectId: v.project?.id ?? null })
    setBusy(0)
    try {
      const { data } = await send(edit ? `/api/work/${task.id}` : '/api/work', edit ? 'PATCH' : 'POST', body, files, setBusy)
      toast.success(edit ? 'Saved' : data.length > 1 ? `${data.length} people have the task` : v.people.length && !self ? `${v.people[0].name} has the task` : 'Task created')
      onOpenChange(false); onSaved?.(data)
    } catch (err) { toast.error(err.message) } finally { setBusy(null) }
  }

  const step = (i, text) => set('steps')(v.steps.map((s, n) => (n === i ? { ...s, text } : s)))
  const label = busy > 0 && busy < 1 && files.length ? `Uploading ${Math.round(busy * 100)}%` : edit ? 'Save' : v.people.length > 1 ? `Give to ${v.people.length} people` : toOthers && v.people.length ? 'Give task' : 'Create task'

  return (
    <Modal open={open} onOpenChange={(x) => !saving && onOpenChange(x)} size="lg" title={edit ? 'Change the task' : project ? `New task on ${project.name}` : give ? 'Assign a task' : 'New task'}>
      <div className="space-y-5" onPaste={(e) => { const f = eventFiles(e); if (f.length) { e.preventDefault(); setFiles(l => addFiles(l, f)) } }}>
        <Field label="What needs doing?" htmlFor="task-title" required error={error.title}><Input id="task-title" autoFocus value={v.title} maxLength={LIMITS.title} invalid={!!error.title} onChange={e => set('title')(e.target.value)} placeholder="Design the home page banner" /></Field>
        <Field label="Details" htmlFor="task-details"><Textarea id="task-details" rows={4} value={v.description} maxLength={LIMITS.description} onChange={e => set('description')(e.target.value)} placeholder="What the result should be, links, sizes, anything they need to know" /></Field>

        <div className="space-y-2">
          {v.steps.map((s, i) => (
            <div key={s.id ?? i} className="flex items-center gap-2">
              <span className="w-5 shrink-0 text-right text-xs tabular-nums text-gray-400">{i + 1}</span>
              <Input value={s.text} autoFocus={!s.id && i === v.steps.length - 1 && !s.text} maxLength={LIMITS.checkText} aria-label={`Step ${i + 1}`} onChange={e => step(i, e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); if (s.text.trim() && v.steps.length < LIMITS.checklist) set('steps')([...v.steps, { text: '' }]) } }} placeholder="One step" />
              <Button variant="ghost" size="icon-sm" aria-label={`Remove step ${i + 1}`} onClick={() => set('steps')(v.steps.filter((_, n) => n !== i))}><X /></Button>
            </div>
          ))}
          <div className="-ml-2 flex flex-wrap gap-1">
            <Button variant="ghost" size="sm" className="text-gray-600" disabled={v.steps.length >= LIMITS.checklist} onClick={() => set('steps')([...v.steps, { text: '' }])}><ListPlus /> {v.steps.length ? 'Another step' : 'Split into steps'}</Button>
            <AttachButton disabled={saving} onFiles={(f) => setFiles(l => addFiles(l, f))} />
          </div>
          {edit && task.files.filter(f => !gone.includes(f.id)).length > 0 && <PickedFiles files={task.files.filter(f => !gone.includes(f.id))} disabled={saving} onRemove={i => setGone(g => [...g, task.files.filter(f => !g.includes(f.id))[i].id])} />}
          <PickedFiles files={files} disabled={saving} onRemove={i => setFiles(l => l.filter((_, n) => n !== i))} />
        </div>

        {give && <Field label={edit ? 'Who does it?' : 'Who should do it?'} hint={edit ? undefined : v.people.length > 1 ? 'Each person gets the task as their own, and is scored on it.' : 'Pick one person or several. You can also leave it open and decide later.'}><PeoplePick key={edit ? 'one' : 'many'} single={edit} value={v.people} onChange={set('people')} projectId={v.project?.id} /></Field>}

        <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
          <Field label="Deadline" className="col-span-2"><DatePicker value={v.day} onChange={(d) => setV(s => ({ ...s, day: d, time: d ? s.time : '' }))} placeholder="No deadline" /></Field>
          <Field label="Time" htmlFor="task-time" hint={v.day && !v.time ? 'End of the day' : undefined}><Input id="task-time" type="time" value={v.time} disabled={!v.day} onChange={e => set('time')(e.target.value)} /></Field>
          <Field label="Hours" htmlFor="task-hours" hint="Your guess"><Input id="task-hours" type="number" min="0" step="0.5" inputMode="decimal" value={v.hours} onChange={e => set('hours')(e.target.value)} /></Field>
          <Field label="Priority" className="col-span-2" hint={toOthers ? 'Urgent work counts more in their score' : undefined}><Select value={v.priority} onChange={x => x && set('priority')(x)} options={PRIORITIES.map(p => ({ value: p, label: PRIORITY[p].label }))} /></Field>
          {toOthers && <Field label="Who checks it?" className="col-span-2"><CheckerPick value={v.checker} onChange={set('checker')} clearable={!edit} /></Field>}
        </div>

        {!edit && !project && <Field label="Project (optional)" hint={v.project ? undefined : 'Only if the work belongs to one. You then choose how much of it they see.'}><ProjectPick value={v.project} onChange={set('project')} /></Field>}
        {v.project && toOthers && (
          <Field label={`What do they see of ${edit || project ? 'the project' : v.project.name}?`}><ShareBox projectId={v.project.id} value={v.share} onChange={set('share')} /></Field>
        )}
        {v.project && (
          <label className="flex cursor-pointer items-start gap-2.5 text-sm text-gray-800">
            <input type="checkbox" checked={v.client} onChange={e => set('client')(e.target.checked)} className="mt-0.5 size-4 rounded border-gray-300 text-gray-900 focus:ring-ring/50" />
            <span>The customer sees this task in their panel<span className="block text-xs text-muted-foreground">Only its title, status and deadline.</span></span>
          </label>
        )}
      </div>
      <ModalFooter>
        <Button variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>Cancel</Button>
        <Button onClick={save} loading={saving}>{label}</Button>
      </ModalFooter>
    </Modal>
  )
}

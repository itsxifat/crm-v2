/**
 * lib/tasks/legacy.js — SERVER-ONLY: the task fields as the phone app and older screens send
 * them → what lib/tasks/service.js takes. One person per task, a plain status.
 */
import { dhakaDayKey } from '@/lib/dhakaTime'
import { deadlineOf, parseDue } from './deadline'
import { TaskError } from './access'
import { editTask, moveTo } from './service'

/** What a customer gets of a task that is shown to them. */
export const forCustomer = ({ id, title, status, dueDate, completedAt, projectId, createdAt }) => ({ id, title, status, dueDate, completedAt, projectId, createdAt })

/** A new task. */
export const fromLegacy = (b) => ({
  title: b.title, description: b.description, priority: b.priority, due: b.dueDate ?? null, estimatedHours: b.estimatedHours ?? null,
  projectId: b.projectId || null, isClientVisible: !!b.isClientVisible, people: b.assignedEmployeeId ? [b.assignedEmployeeId] : [], share: b.share,
  allowPast: true,                                     // these forms have no way to say why not
})

const EDITS = ['title', 'description', 'priority', 'estimatedHours', 'isClientVisible', 'assignedEmployeeId']

/** An edit: the changed fields first, then the status. What did not change is not an edit. */
export async function legacyEdit({ me, task, rights, body }) {
  const b = { allowPast: true }
  for (const k of EDITS) if (body[k] !== undefined && String(body[k] ?? '') !== String(task[k] ?? '')) b[k] = body[k]
  if (body.dueDate !== undefined) {
    const due = parseDue(body.dueDate)
    if (!due) throw new TaskError('That deadline is not a date', 422, 'due')
    // They know only days: the same day again leaves a deadline with a time alone.
    const day = (d) => (d ? dhakaDayKey(d) : null)
    if (day(due.dueDate) !== day(deadlineOf(task))) b.due = body.dueDate
  }
  if (Object.keys(b).length > 1) await editTask({ me, task, rights, body: b })
  if (body.status !== undefined) await moveTo({ me, task, rights, status: body.status })
  return task
}


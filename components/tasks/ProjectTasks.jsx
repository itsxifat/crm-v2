'use client'

import { useState } from 'react'
import Link from 'next/link'
import { Circle, Plus } from 'lucide-react'
import { Card, CardAction, CardDescription, CardHeader, CardTitle } from '@/components/ui/Card'
import Button from '@/components/ui/Button'
import EmptyState from '@/components/ui/EmptyState'
import { FilteredList } from '@/components/ui/ListFilters'
import { usePermission } from '@/components/auth/Can'
import { cn } from '@/lib/utils'
import { STATUS, isOpen } from '@/lib/tasks/constants'
import TaskForm from './TaskForm'
import { Person, PriorityBadge, StateBadge, day, dueWords } from './bits'

/** The Tasks tab of a project. Giving a task here puts it in the person's task panel. */
export default function ProjectTasks({ project, reload, form, setForm }) {
  const { can } = usePermission()
  const [made, setMade] = useState(null)
  const tasks = project.tasks ?? [], done = tasks.filter(t => t.status === 'COMPLETED').length, counted = tasks.filter(t => t.status !== 'CANCELLED').length
  const add = can('tasks.create') && <Button variant="outline" size="sm" onClick={() => setForm(true)}><Plus /> {can('tasks.assign') ? 'Assign task' : 'New task'}</Button>
  return (
    <Card className="overflow-hidden">
      <CardHeader className="border-b border-gray-100 pb-4">
        <div><CardTitle>Tasks</CardTitle><CardDescription>{done} of {counted} done{made && <>. <Link href={`/admin/tasks/${made}`} className="font-medium text-gray-900 underline underline-offset-4">Open the new task</Link></>}</CardDescription></div>
        <CardAction>{add}</CardAction>
      </CardHeader>
      {!tasks.length ? <EmptyState icon={Circle} title="No tasks yet" description="Give someone work on this project and choose how much of it they see." action={add || undefined} /> : (
        <FilteredList rows={tasks} text={t => [t.title, t.description, STATUS[t.status]?.label, t.priority, t.person?.name]} date={t => t.due ?? t.dueDate} placeholder="Task or person…" dateLabel="Due any day">{shown => (
          <ul className="divide-y divide-gray-100">
            {shown.map(t => {
              const open = isOpen(t), late = open && t.due && new Date(t.due) < new Date(), off = !open && t.status !== 'IN_REVIEW'
              return (
                <li key={t.id} className={cn('relative flex flex-col gap-2 px-5 py-3.5 md:flex-row md:items-center md:gap-4', t.canOpen && 'transition-colors hover:bg-gray-50/70')}>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      {t.canOpen ? <Link href={`/admin/tasks/${t.id}`} className={cn('text-sm font-medium outline-none after:absolute after:inset-0 focus-visible:underline', off ? 'text-gray-500' : 'text-gray-900')}>{t.title}</Link> : <span className={cn('text-sm font-medium', off ? 'text-gray-500' : 'text-gray-900')}>{t.title}</span>}
                      {(t.priority === 'HIGH' || t.priority === 'URGENT') && !off && <PriorityBadge priority={t.priority} />}
                    </div>
                    {t.description && <p className="mt-0.5 truncate text-[13px] text-muted-foreground">{t.description}</p>}
                  </div>
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-2 md:shrink-0">
                    <span className="md:w-40"><Person person={t.person} /></span>
                    <span className={cn('text-[13px] tabular-nums md:w-28', late ? 'font-medium text-red-600' : 'text-muted-foreground')}>{t.status === 'COMPLETED' ? `Done ${day(t.completedAt ?? t.updatedAt)}` : off ? '' : dueWords(t.due, t.dueHasTime, { late })}</span>
                    <span className="flex md:w-28 md:justify-end"><StateBadge row={{ ...t, declined: open && t.assignmentStatus === 'DECLINED' }} /></span>
                  </div>
                </li>
              )
            })}
          </ul>
        )}</FilteredList>
      )}
      <TaskForm open={form} onOpenChange={setForm} project={{ id: project.id, name: project.name }} can={{ give: can('tasks.assign') }} onSaved={(d) => { setMade(d.length === 1 ? d[0].id : null); reload() }} />
    </Card>
  )
}

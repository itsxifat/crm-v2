'use client'

import { useEffect, useState } from 'react'
import { Eye, EyeOff, FolderOpen, Lock } from 'lucide-react'
import { format } from 'date-fns'
import { cn } from '@/lib/utils'
import { formatMoney } from '@/lib/currencies'
import { SHARE, SHARE_FIELDS, SHARE_KEYS, SHARE_LEVELS } from '@/lib/tasks/constants'
import { humanize } from './bits'
import { call } from './api'

const ICON = { TASK: EyeOff, CHOSEN: Eye, FULL: FolderOpen }
const date = (d) => (d ? format(new Date(d), 'd MMM yyyy') : null)

/** A detail's value in a few words, or null when the project has none. */
const PREVIEW = {
  name:        (d) => [d.name, d.code].filter(Boolean).join(' · '),
  status:      (d) => humanize(d.status),
  dates:       (d) => [date(d.startDate), date(d.deadline)].filter(Boolean).join(' to '),
  description: (d) => d.description,
  brief:       (d) => d.brief,
  client:      (d) => d.client,
  team:        (d) => d.team?.map(p => p.name).join(', '),
  milestones:  (d) => d.milestones?.map(m => m.title).join(', '),
  files:       (d) => d.files,
  value:       (d) => (d.value ? formatMoney(d.value, d.currency) : null),
}
const plain = (s) => String(s ?? '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()

/** How much of the project goes with the task. Shows the real values, so the giver sees what they give away. */
export default function ShareBox({ projectId, value, onChange }) {
  const [info, setInfo] = useState(null)
  const [error, setError] = useState(null)
  useEffect(() => {
    let on = true
    setInfo(null); setError(null)
    call(`/api/work/projects/${projectId}`).then(r => on && setInfo(r.data)).catch(err => on && setError(err.message))
    return () => { on = false }
  }, [projectId])

  const set = (k, on) => onChange({ level: 'CHOSEN', fields: SHARE_KEYS.filter(x => (x === k ? on : value.fields.includes(x))) })
  return (
    <fieldset className="rounded-lg border border-gray-200/80">
      <legend className="sr-only">What they see of the project</legend>
      <div className="grid gap-px overflow-hidden rounded-t-lg bg-gray-100 sm:grid-cols-3">
        {SHARE_LEVELS.map(l => {
          const Icon = ICON[l], on = value.level === l
          return (
            <label key={l} className={cn('flex cursor-pointer items-start gap-2.5 bg-white px-3 py-2.5 transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-inset has-[:focus-visible]:ring-ring/50', on ? 'bg-gray-50' : 'hover:bg-gray-50/70')}>
              <input type="radio" name="share" checked={on} onChange={() => onChange({ level: l, fields: value.fields })} className="mt-0.5 size-4 border-gray-300 text-gray-900 focus:ring-0" />
              <span className="min-w-0"><span className="flex items-center gap-1.5 text-sm font-medium text-gray-900"><Icon className="size-3.5 text-gray-400" /> {SHARE[l].label}</span><span className="mt-0.5 block text-xs text-muted-foreground">{SHARE[l].hint}</span></span>
            </label>
          )
        })}
      </div>
      {value.level === 'CHOSEN' && (
        <div className="divide-y divide-gray-100 border-t border-gray-100">
          {error && <p className="px-3 py-3 text-[13px] text-red-600">{error}</p>}
          {SHARE_KEYS.map(k => {
            const fieldInfo = SHARE_FIELDS[k], locked = fieldInfo.money && info && !info.money && !value.fields.includes(k)
            const text = info ? plain(PREVIEW[k](info.details)) : ''
            return (
              <label key={k} className={cn('flex items-center gap-3 px-3 py-2', locked ? 'opacity-60' : 'cursor-pointer hover:bg-gray-50/70')}>
                <input type="checkbox" checked={value.fields.includes(k)} disabled={locked} onChange={e => set(k, e.target.checked)} className="size-4 shrink-0 rounded border-gray-300 text-gray-900 focus:ring-ring/50" />
                <span className="w-40 shrink-0 text-[13px] text-gray-900">{fieldInfo.label}</span>
                <span className="min-w-0 flex-1 truncate text-[13px] text-muted-foreground" title={text || undefined}>{locked ? <span className="inline-flex items-center gap-1"><Lock className="size-3" /> only for people who see project money</span> : !info ? '' : text || 'Nothing there yet'}</span>
              </label>
            )
          })}
        </div>
      )}
      <p className="border-t border-gray-100 px-3 py-2 text-xs text-muted-foreground">People on the project&apos;s team, and managers, can open the project anyway.</p>
    </fieldset>
  )
}

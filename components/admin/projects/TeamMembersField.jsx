'use client'

import { X } from 'lucide-react'
import Avatar from '@/components/ui/Avatar'
import PeoplePicker from '@/components/ui/PeoplePicker'

/** A project's team members, as the API returns them (populated users), for TeamMembersField. */
export function teamFromProject(project) {
  return (project?.teamMembers ?? [])
    .filter(m => m && typeof m === 'object')
    .map(m => ({ id: m.id ?? m._id?.toString(), name: m.name ?? 'Team member', avatar: m.avatar ?? null }))
    .filter(m => m.id)
}

/**
 * The people on a project's team: one chip each, and a search to add staff.
 * Team members are CRM logins (User ids); staff without a login are not offered.
 *
 * @param {object}   props
 * @param {Array<{ id: string, name: string, avatar?: string|null }>} props.value
 * @param {(members: Array) => void} props.onChange
 * @param {string[]} [props.excludeIds]  logins not offered (the project manager)
 * @param {boolean}  [props.disabled]
 */
export default function TeamMembersField({ value = [], onChange, excludeIds = [], disabled = false }) {
  const taken = new Set([...value.map(m => m.id), ...excludeIds.filter(Boolean)])

  function add(person) {
    if (!person?.userId || taken.has(person.userId)) return
    onChange([...value, { id: person.userId, name: person.name, avatar: person.avatar ?? null }])
  }

  return (
    <div className="space-y-2">
      {value.length > 0 && (
        <ul className="flex flex-wrap gap-1.5" aria-label="Team members">
          {value.map(m => (
            <li key={m.id}
              className="inline-flex items-center gap-1.5 rounded-full border border-gray-200 bg-white py-0.5 pl-0.5 pr-1 text-[13px] shadow-xs">
              <Avatar name={m.name} src={m.avatar} size="xs" />
              <span className="max-w-[12rem] truncate text-gray-800">{m.name}</span>
              {!disabled && (
                <button type="button" onClick={() => onChange(value.filter(x => x.id !== m.id))}
                  aria-label={`Remove ${m.name} from the team`}
                  className="grid size-5 place-items-center rounded-full text-gray-400 hover:bg-gray-100 hover:text-gray-700">
                  <X className="size-3.5" />
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {!disabled && (
        <PeoplePicker types={['EMPLOYEE']} typeFilter={false} value={null} onChange={add}
          placeholder="Add a team member…" filter={p => !!p.userId && !taken.has(p.userId)} />
      )}
    </div>
  )
}

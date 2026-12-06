/**
 * lib/projectTeam.js — who may be on a project's team (server only).
 *
 * A project's team is its project manager (`projectManagerId`) and its members
 * (`teamMembers`), all CRM staff logins (User ids). Team members see the project,
 * its discussion and files, and submit their own expenses on it from My Expenses.
 */

import { User } from '@/models'
import { isValidObjectId } from '@/lib/objectId'

export const MAX_TEAM_MEMBERS = 50
const STAFF_ROLES = ['SUPER_ADMIN', 'MANAGER', 'EMPLOYEE']

/**
 * Check a project manager and / or team members sent by a form.
 *
 * @param {{ projectManagerId?: string|null, teamMembers?: string[] }} input
 *        undefined ⇒ leave that field as it is; null / '' ⇒ no project manager
 * @param {{ current?: { projectManagerId?, teamMembers? } }} [opts]  the project as it is
 *        (edits): its PM is kept when none is sent, and people already on it are not checked again
 * @returns {Promise<{ projectManagerId?: string|null, teamMembers?: string[] } | { error: string, field: string }>}
 *   Members are de-duplicated, in the order given, without the project manager
 *   (who is on the team anyway).
 */
export async function checkProjectTeam({ projectManagerId, teamMembers } = {}, { current = null } = {}) {
  const out = {}
  const idOf = (x) => String(x?._id ?? x ?? '')
  const currentManagerId = current?.projectManagerId ? idOf(current.projectManagerId) : null
  const already = new Set([currentManagerId, ...(current?.teamMembers ?? []).map(idOf)].filter(Boolean))

  if (projectManagerId !== undefined) {
    const pm = projectManagerId ? String(projectManagerId) : null
    if (pm && !isValidObjectId(pm)) return { error: 'Choose the project manager from the list', field: 'projectManagerId' }
    out.projectManagerId = pm
  }

  if (teamMembers !== undefined) {
    if (!Array.isArray(teamMembers)) return { error: 'Team members must be a list', field: 'teamMembers' }
    const ids = [...new Set(teamMembers.map(x => String(x?.id ?? x?._id ?? x ?? '').trim()).filter(Boolean))]
    if (ids.some(id => !isValidObjectId(id))) return { error: 'Choose team members from the list', field: 'teamMembers' }
    const pm = out.projectManagerId !== undefined ? out.projectManagerId : currentManagerId
    out.teamMembers = ids.filter(id => id !== pm)
    if (out.teamMembers.length > MAX_TEAM_MEMBERS)
      return { error: `A project team can have up to ${MAX_TEAM_MEMBERS} members`, field: 'teamMembers' }
  }

  // Everyone named must be a staff login. (Inactive ones are not refused: someone who
  // has left can stay listed on an old project's team; the picker offers active people.)
  const named = [...(out.projectManagerId ? [out.projectManagerId] : []), ...(out.teamMembers ?? [])]
    .filter(id => !already.has(id))
  if (named.length) {
    const users = await User.find({ _id: { $in: named } }).select('role').lean()
    const roles = new Map(users.map(u => [String(u._id), u.role]))
    for (const id of named) {
      if (STAFF_ROLES.includes(roles.get(id))) continue
      const field = id === out.projectManagerId ? 'projectManagerId' : 'teamMembers'
      return { error: field === 'projectManagerId' ? 'The project manager must be a staff member' : 'Team members must be staff members', field }
    }
  }
  return out
}

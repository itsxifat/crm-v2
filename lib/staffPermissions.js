/**
 * lib/staffPermissions.js — limits on changing another staff member's login or access.
 *
 * Permissions, not the base role, decide what an EMPLOYEE can do, so an EMPLOYEE may
 * hold as much as a Manager or more. Two rules follow:
 *   • nobody can give a permission they do not hold themselves
 *   • nobody can change the login or access of someone who holds more than they do
 *     (resetting that person's password would hand over everything they can reach)
 * A Super Admin holds everything, so neither rule ever limits one.
 */

import { CustomRole } from '@/models'
import { ALL_PERMISSIONS, DEFAULT_ROLE_PERMISSIONS, applyPermissionOverrides, canDo } from '@/lib/rbac'

/**
 * The permissions a staff member has: their custom role's (or the base-role defaults),
 * plus and minus their personal ones. Same result as the session gets in lib/auth.js.
 *
 * @param {{ role?: string, customRoleId?: any, permissionOverrides?: { added?: string[], removed?: string[] } }} person
 * @returns {Promise<string[]>}
 */
export async function permissionsOf({ role, customRoleId, permissionOverrides }) {
  if (role === 'SUPER_ADMIN') return ALL_PERMISSIONS
  const custom = customRoleId ? await CustomRole.findById(customRoleId).select('permissions').lean() : null
  return applyPermissionOverrides(custom ? custom.permissions : DEFAULT_ROLE_PERMISSIONS[role], permissionOverrides)
}

/**
 * Permissions a change would newly give someone that the person making it does not hold.
 * @param {object} session
 * @param {string[]} before — what the person has now
 * @param {string[]} after  — what they would have
 * @returns {string[]}
 */
export function grantsNotHeld(session, before, after) {
  return after.filter(p => !before.includes(p) && !canDo(session, p))
}

/**
 * Does someone hold a permission, beyond what every EMPLOYEE has by default, that the
 * person acting does not?
 * @param {object} session
 * @param {string[]} permissions — from permissionsOf()
 * @returns {boolean}
 */
export function holdsMoreThan(session, permissions) {
  return permissions.some(p => !DEFAULT_ROLE_PERMISSIONS.EMPLOYEE.includes(p) && !canDo(session, p))
}

/** lib/mobile/audience.js — resolving who a notification goes to. */
import { User, Employee, CustomRole } from '@/models'
import { applyPermissionOverrides, DEFAULT_ROLE_PERMISSIONS } from '@/lib/rbac'

const STAFF = ['SUPER_ADMIN', 'MANAGER', 'EMPLOYEE']

/** User ids of active staff holding `permission` (custom roles and overrides included). */
export async function staffWith(permission) {
  const users = await User.find({ role: { $in: STAFF }, isActive: true }).select('role').lean()
  const emps  = await Employee.find({ userId: { $in: users.map(u => u._id) } }).select('userId customRoleId permissionOverrides').lean()
  const roles = await CustomRole.find({ _id: { $in: emps.map(e => e.customRoleId).filter(Boolean) } }).select('permissions').lean()
  const roleOf = new Map(roles.map(r => [String(r._id), r.permissions ?? []]))
  const empOf  = new Map(emps.map(e => [String(e.userId), e]))
  return users.filter(u => {
    if (u.role === 'SUPER_ADMIN') return true
    const emp  = empOf.get(String(u._id))
    const base = (emp?.customRoleId && roleOf.get(String(emp.customRoleId))) ?? DEFAULT_ROLE_PERMISSIONS[u.role]
    return applyPermissionOverrides(base, emp?.permissionOverrides).includes(permission)
  }).map(u => String(u._id))
}

/** User ids for a PushBroadcast audience; only accounts that can sign in. */
export async function audienceUserIds(audience) {
  const active = { isActive: true }
  const ids = async (filter) => (await User.find({ ...active, ...filter }).select('_id').lean()).map(u => String(u._id))
  switch (audience.type) {
    case 'ALL_STAFF':   return ids({ role: { $in: STAFF } })
    case 'ROLES':       return ids({ role: { $in: audience.roles } })
    case 'CLIENTS':     return ids({ role: 'CLIENT' })
    case 'FREELANCERS': return ids({ role: 'FREELANCER' })
    case 'USERS':       return ids({ _id: { $in: audience.userIds } })
    case 'DEPARTMENTS': {
      const wanted = new Set(audience.departments.map(d => d.trim().toLowerCase()))
      const emps = await Employee.find({ resigned: { $ne: true } }).select('userId department').lean()
      return ids({ _id: { $in: emps.filter(e => wanted.has(String(e.department ?? '').trim().toLowerCase())).map(e => e.userId) } })
    }
    default: return []
  }
}

/**
 * lib/mobile/bootstrap.js — everything the app needs to draw itself for one person:
 * who they are, what they may do, and which of the optional modules they have.
 */
import { Notification, MailAccount, Setting, Employee, Freelancer, Client } from '@/models'
import { authOptions } from '@/lib/auth'
import { DEFAULT_ROLE_PERMISSIONS, canDo } from '@/lib/rbac'
import { phoneAccess } from '@/lib/telephony/access'
import { getMyCompanies } from '@/lib/clientAccess'
import { pushAccount } from './push'
import { mintClaims } from './tokens'

// Builds older than this are told to update before they go on.
export const MIN_APP_VERSION = '1.0.0'

const STAFF = ['SUPER_ADMIN', 'MANAGER', 'EMPLOYEE']

export async function bootstrapFor(user, device) {
  // Through the same callbacks as every request, so the app and the API always agree.
  const token = await authOptions.callbacks.jwt({ token: await mintClaims(user, device) })
  const session = await authOptions.callbacks.session({ session: { user: { name: token.name, email: token.email } }, token })
  const u = session.user
  const staff = STAFF.includes(u.role)

  const [unread, companyRow, phone, mailboxes, employee, freelancer, companies, push] = await Promise.all([
    Notification.countDocuments({ userId: u.id, isRead: false }),
    Setting.findOne({ key: 'company_name' }).lean(),
    staff ? phoneAccess(session).catch(() => null) : null,
    !staff ? 0 : canDo(session, 'mail.manage') ? MailAccount.countDocuments({ isActive: true })
      : MailAccount.countDocuments({ isActive: true, assignedUsers: u.id }),
    staff ? Employee.findOne({ userId: u.id }).select('designation department').lean() : null,
    u.role === 'FREELANCER' ? Freelancer.findOne({ userId: u.id }).select('type').lean() : null,
    u.role === 'CLIENT' ? getMyCompanies(u.id) : [],
    pushAccount().then(a => !!a).catch(() => false),
  ])

  return {
    user: {
      id: u.id, name: u.name, email: u.email, role: u.role, avatar: u.avatar ?? null,
      designation: employee?.designation ?? null, department: employee?.department ?? null,
      employeeId: employee ? String(employee._id) : null,
      freelancerType: freelancer?.type ?? null,
      mustChangePassword: !!u.mustChangePassword,
      needsOnboarding: !!u.needsOnboarding, needsVerification: !!u.needsVerification,
      activeClientId: u.activeClientId ?? null,
    },
    permissions: u.role === 'SUPER_ADMIN' ? ['*'] : staff ? (u.permissions ?? DEFAULT_ROLE_PERMISSIONS[u.role] ?? []) : [],
    companies: companies.map(c => ({ id: String(c._id), name: c.company || c.contactPerson || c.clientCode, code: c.clientCode ?? null, logo: c.logo ?? null })),
    modules: {
      phone: !!phone?.ok, extension: phone?.ok ? phone.extension : null,
      mail: mailboxes > 0,
      push,
    },
    company: companyRow?.value || process.env.NEXT_PUBLIC_APP_NAME || 'Enfinito',
    unread,
    minAppVersion: MIN_APP_VERSION,
  }
}

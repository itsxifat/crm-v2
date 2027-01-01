/**
 * lib/moneySearch.js — find money records by what people remember: the project's ID or name,
 * or who was paid. Returns the extra $or clauses for a ledger, expense or payment filter.
 */
import { Employee, Freelancer, Project, User, Vendor } from '@/models'
import { ciContains } from '@/lib/searchMatch'
import { codeContains } from '@/lib/codes'

const LIMIT = 300
const idsOf = (rows) => rows.map(r => r._id)

/** Projects whose ID or name contains the text. */
export async function projectIdsLike(search) {
  const code = codeContains(search)
  return idsOf(await Project.find({ $or: [{ name: ciContains(search) }, ...(code ? [{ projectCode: code }] : [])] }).select('_id').limit(LIMIT).lean())
}

/** `{ projectId }` clause, or nothing when no project matches. */
export async function projectClauses(search) {
  const ids = await projectIdsLike(search)
  return ids.length ? [{ projectId: { $in: ids } }] : []
}

/** Who an expense was paid to, by name: freelancer, agency, supplier or employee. */
export async function payeeClauses(search) {
  const rx = ciContains(search)
  const users = idsOf(await User.find({ name: rx }).select('_id').limit(LIMIT).lean())
  const [freelancers, vendors, employees] = await Promise.all([
    Freelancer.find({ $or: [{ 'agencyInfo.agencyName': rx }, ...(users.length ? [{ userId: { $in: users } }] : [])] }).select('_id').limit(LIMIT).lean(),
    Vendor.find({ company: rx }).select('_id').limit(LIMIT).lean(),
    users.length ? Employee.find({ userId: { $in: users } }).select('_id').limit(LIMIT).lean() : [],
  ])
  const f = idsOf(freelancers), v = idsOf(vendors), e = idsOf(employees)
  return [
    ...(f.length ? [{ freelancerId: { $in: f } }, { agencyId: { $in: f } }] : []),
    ...(v.length ? [{ vendorId: { $in: v } }] : []),
    ...(e.length ? [{ paidToEmployeeId: { $in: e } }] : []),
  ]
}

/**
 * lib/support/people.js — SERVER-ONLY: the people a ticket can be given to. Everyone works
 * on it through their own CRM login; a supplier without one gets it when first assigned.
 */
import bcrypt from 'bcryptjs'
import { randomBytes } from 'crypto'
import { Employee, Freelancer, User, Vendor } from '@/models'
import { ciContains, ciEquals } from '@/lib/searchMatch'
import { isValidObjectId } from '@/lib/objectId'
import { getConfig } from '@/lib/getConfig'
import { sendVendorInviteEmail } from '@/lib/mailer'
import { TicketError } from './access'
import { KINDS } from './constants'

const STAFF = ['SUPER_ADMIN', 'MANAGER', 'EMPLOYEE']

/**
 * Search everyone who can be assigned: [{ kind, id, userId, name, sub, avatar, login }].
 * `id` is the user for staff, the freelancer / supplier record otherwise. login: YES,
 * INVITE (gets a login when assigned), NO_EMAIL (a supplier we can't invite yet) or
 * UNVERIFIED (middleware.js keeps them on their profile page until it is approved).
 * `contacts`: may this person see who the contact at a supplier is (pii.contact.view)?
 */
export async function searchPeople({ q = '', kinds = KINDS, limit = 30, contacts = false }) {
  const rx = q ? ciContains(q) : null
  const named = rx ? await User.find({ name: rx }).distinct('_id') : null
  const jobs = [], { verification } = await getConfig()
  const login = (gate, status) => (verification?.[gate] !== false && status !== 'APPROVED' ? 'UNVERIFIED' : 'YES')

  if (kinds.includes('EMPLOYEE')) jobs.push((async () => {
    const byWork = rx ? await Employee.find({ $or: [{ department: rx }, { designation: rx }, { position: rx }] }).distinct('userId') : null
    const users = await User.find({ role: { $in: STAFF }, isActive: true, ...(rx ? { _id: { $in: [...named, ...byWork] } } : {}) }).select('name avatar role').sort({ name: 1 }).limit(limit).lean()
    const emps = new Map((await Employee.find({ userId: { $in: users.map(u => u._id) } }).select('userId designation position department resigned profileStatus').lean()).map(e => [String(e.userId), e]))
    return users.filter(u => !emps.get(String(u._id))?.resigned).map(u => {
      const e = emps.get(String(u._id))
      return { kind: 'EMPLOYEE', id: String(u._id), userId: String(u._id), name: u.name, avatar: u.avatar ?? null, login: u.role === 'EMPLOYEE' ? login('employeeOnboarding', e?.profileStatus) : 'YES', sub: [e?.designation || e?.position, e?.department].filter(Boolean).join(' · ') || (u.role === 'EMPLOYEE' ? 'Employee' : 'Management') }
    })
  })())

  const types = ['FREELANCER', 'AGENCY'].filter(k => kinds.includes(k))
  if (types.length) jobs.push((async () => {
    const rows = await Freelancer.find({ type: { $in: types }, disabledAt: null, ...(rx ? { $or: [{ userId: { $in: named } }, { skills: rx }, { 'agencyInfo.agencyName': rx }] } : {}) })
      .select('type userId skills agencyInfo.agencyName profileStatus').limit(limit).populate('userId', 'name avatar isActive').lean()
    return rows.filter(f => f.userId?.isActive).map(f => ({
      kind: f.type, id: String(f._id), userId: String(f.userId._id), avatar: f.userId.avatar ?? null, login: login('freelancer', f.profileStatus),
      name: (f.type === 'AGENCY' && f.agencyInfo?.agencyName) || f.userId.name, sub: f.skills?.split(',').slice(0, 2).join(', ').trim() || (f.type === 'AGENCY' ? 'Agency' : 'Freelancer'),
    }))
  })())

  if (kinds.includes('VENDOR')) jobs.push((async () => {
    const rows = await Vendor.find(rx ? { $or: [{ company: rx }, { serviceType: rx }, ...(contacts ? [{ contactName: rx }] : [])] } : {}).select('company contactName serviceType email userId').sort({ company: 1 }).limit(limit).populate('userId', 'avatar isActive').lean()
    return rows.filter(v => !v.userId || v.userId.isActive).map(v => ({
      kind: 'VENDOR', id: String(v._id), userId: v.userId ? String(v.userId._id) : null, name: v.company, avatar: v.userId?.avatar ?? null,
      sub: [v.serviceType, contacts && v.contactName].filter(Boolean).join(' · ') || 'Supplier', login: v.userId ? 'YES' : v.email ? 'INVITE' : 'NO_EMAIL',
    }))
  })())

  // One of each kind in turn, so a long staff list does not push the others out.
  const lists = await Promise.all(jobs), out = []
  for (let i = 0; out.length < limit && lists.some(l => i < l.length); i++) for (const l of lists) if (l[i]) out.push(l[i])
  return out.slice(0, limit)
}

/** Give a supplier their CRM login and email them how to set a password. */
async function loginForVendor(vendor) {
  const email = String(vendor.email ?? '').trim().toLowerCase()
  if (!email) throw new TicketError(`${vendor.company} has no email yet. Add it on the Vendors page, then assign them`)
  const taken = await User.findOne({ email: ciEquals(email) }).select('role isActive').lean()
  if (taken && (taken.role !== 'VENDOR' || await Vendor.exists({ userId: taken._id, _id: { $ne: vendor._id } }))) throw new TicketError(`${vendor.company}: that email already belongs to another account. Use a different one for this supplier`)
  const user = taken ?? await User.create({
    email, role: 'VENDOR', name: vendor.contactName?.trim() || vendor.company, phone: vendor.phone || null, isActive: true, mustChangePassword: true,
    password: await bcrypt.hash(randomBytes(24).toString('hex'), 12),   // nobody knows it: they set their own
  })
  const linked = await Vendor.updateOne({ _id: vendor._id, userId: null }, { $set: { userId: user._id } })
  if (linked.modifiedCount && !taken) sendVendorInviteEmail({ to: email, name: user.name, company: vendor.company }).catch(err => console.error('[support] supplier invitation', vendor._id.toString(), err.message))
  return String(user._id)
}

/** Turn what was picked ([{ kind, id }]) into ticket people: [{ userId, kind, name }]. */
export async function resolvePeople(picked) {
  const out = []
  for (const { kind, id } of picked) {
    if (!KINDS.includes(kind) || !isValidObjectId(id)) throw new TicketError('Someone you picked was not found')
    if (kind === 'EMPLOYEE') {
      const u = await User.findOne({ _id: id, role: { $in: STAFF }, isActive: true }).select('name').lean()
      if (!u) throw new TicketError('An employee you picked no longer has access')
      out.push({ userId: String(u._id), kind, name: u.name })
    } else if (kind === 'VENDOR') {
      const v = await Vendor.findById(id).select('company contactName email phone userId').lean()
      if (!v) throw new TicketError('A supplier you picked was not found')
      out.push({ userId: v.userId ? String(v.userId) : await loginForVendor(v), kind, name: v.company })
    } else {
      const f = await Freelancer.findOne({ _id: id, type: kind, disabledAt: null }).select('userId agencyInfo.agencyName').populate('userId', 'name isActive').lean()
      if (!f?.userId?.isActive) throw new TicketError(`A${kind === 'AGENCY' ? 'n agency' : ' freelancer'} you picked no longer has access`)
      out.push({ userId: String(f.userId._id), kind, name: (kind === 'AGENCY' && f.agencyInfo?.agencyName) || f.userId.name })
    }
  }
  return [...new Map(out.map(p => [p.userId, p])).values()]
}

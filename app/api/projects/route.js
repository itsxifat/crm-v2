export const dynamic = 'force-dynamic'
import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import connectDB from '@/lib/mongodb'
import { Project, Vendor, ProjectVendor, Client, User } from '@/models'
import { resolveActiveClient } from '@/lib/clientAccess'
import { canDo, requirePerm, seesOnlyOwn } from '@/lib/rbac'
import { isValidObjectId } from '@/lib/objectId'
import { canViewProjectFinancials } from '@/lib/projectAccess'
import { calcPeriodEnd, STATUS_META } from '@/lib/ventures'
import { dhakaDayKey, parseDhakaDay } from '@/lib/dhakaTime'
import { ciContains, wordMatches, amountQuery, amountEquals, moneyOf } from '@/lib/searchMatch'
import { codeContains } from '@/lib/codes'
import { getConfig } from '@/lib/getConfig'
import { logActivity } from '@/lib/logActivity'
import { syncSoon } from '@/lib/encloud/sync'
import { checkProjectVentures } from '@/lib/units'
import { checkProjectTeam } from '@/lib/projectTeam'
import { z } from 'zod'

const schema = z.object({
  name:             z.string().min(1),
  description:      z.string().optional().nullable(),
  clientId:         z.string().min(1),
  // Lead venture and / or every venture of the project (lead first or `venture`).
  venture:          z.string().min(1).optional(),
  ventures:         z.array(z.string().min(1)).max(20).optional(),
  category:         z.string().min(1),
  subcategory:      z.string().optional().nullable(),
  projectType:      z.enum(['FIXED','MONTHLY']),
  projectManagerId: z.string().optional().nullable(),
  teamMembers:      z.array(z.string()).optional(),
  status:           z.string().optional(),
  priority:         z.enum(['LOW','MEDIUM','HIGH','URGENT']).default('MEDIUM'),
  startDate:        z.string().optional().nullable(),
  deadline:         z.string().optional().nullable(),
  budget:           z.coerce.number().min(0).optional(),
  currency:         z.string().default('BDT'),
  tags:             z.string().optional().nullable(),
})

// Words the list shows for stored codes, so typing what is on screen finds it.
const STATUS_WORDS   = Object.fromEntries(Object.entries(STATUS_META).map(([k, m]) => [k, m.label]))
const TYPE_WORDS     = { FIXED: 'Fixed', MONTHLY: 'Monthly' }
const PRIORITY_WORDS = { LOW: 'Low', MEDIUM: 'Medium', HIGH: 'High', URGENT: 'Urgent' }

/**
 * Free-text search over what the projects list shows, as one $or clause:
 * project code (separators ignored), name, description, category, venture id
 * or name, status words — and, beyond what vendors are shown, subcategory,
 * tags, type and priority words, the client (company, contact person, client
 * code, owner name), the project manager and team members by name and, for
 * callers who may see project financials, amounts equal to net value, paid or
 * due. Resolved here rather than in the caller's filter so role scoping is
 * never widened: the caller $and-s it with that filter.
 */
async function buildSearchClause(search, { vendor, financials }) {
  const rx   = ciContains(search)
  const code = codeContains(search)
  const term = search.toLowerCase()

  const cfg = await getConfig()
  const ventureIds = (cfg.ventures ?? [])
    .filter(v => v?.id && String(v.label ?? '').toLowerCase().includes(term))
    .map(v => v.id)
  const statuses = wordMatches(search, STATUS_WORDS)

  const or = [{ name: rx }, { description: rx }, { category: rx }, { venture: rx }, { ventures: rx }]
  if (code)              or.push({ projectCode: code })
  if (ventureIds.length) or.push({ venture: { $in: ventureIds } }, { ventures: { $in: ventureIds } })
  if (statuses.length)   or.push({ status: { $in: statuses } })
  // Vendors see only code / name / venture / category / status (VENDOR_FIELDS).
  if (vendor) return { $or: or }

  or.push({ subcategory: rx }, { tags: rx })
  const types      = wordMatches(search, TYPE_WORDS)
  const priorities = wordMatches(search, PRIORITY_WORDS)
  if (types.length)      or.push({ projectType: { $in: types } })
  if (priorities.length) or.push({ priority: { $in: priorities } })

  // Client, manager and team are refs — resolve them to id sets first.
  const [clients, users] = await Promise.all([
    Client.find({ $or: [{ company: rx }, { contactPerson: rx }, ...(code ? [{ clientCode: code }] : [])] }).select('_id').lean(),
    User.find({ name: rx }).select('_id').lean(),
  ])
  const userIds  = users.map(u => u._id)
  const viaOwner = userIds.length ? await Client.find({ userId: { $in: userIds } }).select('_id').lean() : []
  const clientIds = [...clients, ...viaOwner].map(c => c._id)
  if (clientIds.length) or.push({ clientId: { $in: clientIds } })
  if (userIds.length)   or.push({ projectManagerId: { $in: userIds } }, { teamMembers: { $in: userIds } })

  // Money is Mixed (numbers or legacy strings), so compare numerically.
  const amount = financials ? amountQuery(search) : null
  if (amount != null) {
    const budget = moneyOf('budget')
    const paid   = moneyOf('paidAmount')
    or.push(amountEquals(amount, [budget, paid, { $max: [0, { $subtract: [budget, paid] }] }]))
  }
  return { $or: or }
}

// GET /api/projects?venture=&projectType=&status=&search=&mine=&page=&limit=
export async function GET(request) {
  try {
    const session = await getServerSession(authOptions)
    if (!session) return NextResponse.json({ error: 'Unauthorised' }, { status: 401 })
    await connectDB()

    const { searchParams } = new URL(request.url)
    const page        = Math.max(1, parseInt(searchParams.get('page')  ?? '1',  10) || 1)
    const limit       = Math.min(200, Math.max(1, parseInt(searchParams.get('limit') ?? '20', 10) || 20))
    const venture        = searchParams.get('venture')
    const projectType    = searchParams.get('projectType')
    const status         = searchParams.get('status')
    const search         = searchParams.get('search')?.trim().slice(0, 100)
    const clientIdFilter = searchParams.get('clientId')
    const startDateParam = searchParams.get('startDate')
    const endDateParam   = searchParams.get('endDate')
    const skip           = (page - 1) * limit

    if (clientIdFilter && !isValidObjectId(clientIdFilter))
      return NextResponse.json({ error: 'Invalid clientId' }, { status: 400 })

    // Date range on the project start date, as Asia/Dhaka calendar days
    // ('YYYY-MM-DD'); endDate is inclusive.
    const rangeFrom = startDateParam ? parseDhakaDay(startDateParam) : null
    const rangeTo   = endDateParam   ? parseDhakaDay(endDateParam)   : null
    if ((startDateParam && !rangeFrom) || (endDateParam && !rangeTo))
      return NextResponse.json({ error: 'Invalid date range' }, { status: 400 })

    const filter = {}
    // A venture finds the projects it leads and those it works on.
    if (venture)        filter.$and        = [{ $or: [{ venture }, { ventures: venture }] }]
    if (projectType)    filter.projectType = projectType
    if (status)         filter.status      = status
    if (clientIdFilter) filter.clientId    = clientIdFilter
    if (rangeFrom || rangeTo) {
      filter.startDate = {}
      if (rangeFrom) filter.startDate.$gte = rangeFrom.start
      if (rangeTo)   filter.startDate.$lt  = rangeTo.next
    }

    // Ownership scoping (kept separate from search so neither clobbers the other)
    const role = session.user.role
    if (role === 'CLIENT') {
      const { clientId } = await resolveActiveClient(session)
      // No resolvable company → no projects (avoid leaking all projects)
      filter.clientId = clientId ?? null
    } else if (role === 'VENDOR') {
      // Vendors only see projects they are explicitly linked to.
      const vendor = await Vendor.findOne({ userId: session.user.id }).select('_id').lean()
      const links  = vendor ? await ProjectVendor.find({ vendorId: vendor._id }).select('projectId').lean() : []
      filter._id = { $in: links.map(l => l.projectId) }
    } else if (
      seesOnlyOwn(session, 'projects') || role === 'FREELANCER' ||
      (role === 'MANAGER' && !canDo(session, 'projects.view'))
    ) {
      filter.$or = [
        { projectManagerId: session.user.id },
        { teamMembers: session.user.id },
      ]
    } else if (!['SUPER_ADMIN', 'MANAGER', 'EMPLOYEE'].includes(role)) {
      filter._id = { $in: [] }
    }
    // mine=true: only the projects the caller manages or is a team member of (My Expenses).
    if (searchParams.get('mine') === 'true') {
      filter.$and = [...(filter.$and ?? []), { $or: [{ projectManagerId: session.user.id }, { teamMembers: session.user.id }] }]
    }

    const populate = [
      { path: 'clientId', select: 'userId clientCode clientType company contactPerson', populate: { path: 'userId', select: 'name avatar' } },
      { path: 'projectManagerId', select: 'name avatar' },
    ]
    const showFinancials = canViewProjectFinancials(session)
    const VENDOR_FIELDS  = ['id', 'projectCode', 'name', 'venture', 'ventures', 'category', 'status', 'startDate', 'deadline']
    const enrich = (p) => {
      const j = p.toJSON()
      if (role === 'VENDOR') return Object.fromEntries(VENDOR_FIELDS.map(k => [k, j[k] ?? null]))
      if (!showFinancials) {
        // Internal cost / margin data — same stripping as GET /api/projects/:id
        for (const k of ['budget', 'paidAmount', 'approvedExpenses', 'profit', 'dueAmount', 'budgetUtilization']) delete j[k]
        return j
      }
      // cash-basis profit: what client paid minus what we spent
      j.profit = (j.paidAmount ?? 0) - (j.approvedExpenses ?? 0)
      // contracted profit: full budget value minus costs (regardless of payment)
      j.contractedProfit = (j.budget ?? 0) - (j.approvedExpenses ?? 0)
      return j
    }

    // Search is $and-ed with the filter: the role scoping above may itself be an $or.
    const where = search
      ? { $and: [filter, await buildSearchClause(search, { vendor: role === 'VENDOR', financials: showFinancials })] }
      : filter

    const [projects, total] = await Promise.all([
      Project.find(where)
        .skip(skip).limit(limit).sort({ createdAt: -1 })
        .populate(populate[0]).populate(populate[1]),
      Project.countDocuments(where),
    ])

    return NextResponse.json({
      data: projects.map(enrich),
      meta: { page, limit, total, pages: Math.ceil(total / limit) },
    })
  } catch (err) {
    console.error('[GET /api/projects]', err)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}

// POST /api/projects
export async function POST(request) {
  try {
    const session = await getServerSession(authOptions)
    const denied  = requirePerm(session, 'projects.create')
    if (denied) return denied
    await connectDB()

    const body   = await request.json()
    const parsed = schema.safeParse(body)
    if (!parsed.success) return NextResponse.json({ error: 'Validation failed', details: parsed.error.flatten() }, { status: 422 })

    const data = { ...parsed.data }
    const chosen = checkProjectVentures(data, await getConfig())
    if (chosen.error) return NextResponse.json({ error: chosen.error, field: 'ventures' }, { status: 422 })
    data.venture  = chosen.venture
    data.ventures = chosen.ventures
    // Project manager and team members: staff logins (lib/projectTeam.js).
    const team = await checkProjectTeam({
      projectManagerId: data.projectManagerId ?? null,
      teamMembers:      data.teamMembers ?? [],
    })
    if (team.error) return NextResponse.json({ error: team.error, field: team.field }, { status: 422 })
    data.projectManagerId = team.projectManagerId
    data.teamMembers      = team.teamMembers
    delete data.orderDate                                  // always set server-side
    data.orderDate  = new Date()
    // Date-only values are stored as UTC midnight of the calendar day; the
    // default is today's date in the business timezone (Asia/Dhaka).
    const startDate = new Date(data.startDate || dhakaDayKey())
    data.startDate  = startDate

    // Monthly retainers have billing periods, not a deadline.
    if (data.projectType === 'MONTHLY') delete data.deadline
    else if (data.deadline) data.deadline = new Date(data.deadline)
    if (!data.status) {
      data.status = data.projectType === 'MONTHLY' ? 'ACTIVE' : 'PENDING'
    }

    if (data.projectType === 'MONTHLY') {
      data.currentPeriodStart = startDate
      data.currentPeriodEnd   = calcPeriodEnd(startDate)
      data.billingDay         = startDate.getDate()
      data.nextBillingDate    = data.currentPeriodEnd
    }

    const project = await new Project(data).save()
    await project.populate([
      { path: 'clientId', select: 'userId clientCode clientType company contactPerson', populate: { path: 'userId', select: 'name avatar' } },
      { path: 'projectManagerId', select: 'name avatar' },
      { path: 'teamMembers', select: 'name avatar' },
    ])
    const j = project.toJSON()
    j.profit = (j.paidAmount ?? 0) - (j.approvedExpenses ?? 0)
    j.contractedProfit = (j.budget ?? 0) - (j.approvedExpenses ?? 0)

    logActivity({
      userId:   session.user.id,
      userRole: session.user.role,
      action:   'CREATE',
      entity:   'PROJECT',
      entityId: project._id.toString(),
      changes:  JSON.stringify({ name: project.name, status: project.status }),
      request,
    })

    // The project's folder in encloud (when connected).
    syncSoon('project', project._id)

    return NextResponse.json({ data: j }, { status: 201 })
  } catch (err) {
    console.error('[POST /api/projects]', err)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}

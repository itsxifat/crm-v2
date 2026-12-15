/**
 * Shared by GET /api/product-users and /api/product-users/[id]: the users of one of
 * our products (Envo accounts, NCOM workspaces — lib/products/catalog.js) as the CRM
 * knows them, with what their product billed them.
 *
 * A product user is a Client record of kind PRODUCT_USER, created by the product's
 * billing sync. A customer of the CRM's own sales who also holds an account (its
 * `<key>Id` set, kind CUSTOMER) is listed too, marked as a customer.
 */
import { Client, Invoice, Project, Quotation, CombinedInvoice, PaymentLink, ProjectPayment } from '@/models'
import { PRODUCTS, PRODUCT_USER } from '@/lib/products/catalog'
import { CLIENT_PII, maskList } from '@/lib/pii'

export const PRODUCT_USER_POPULATE = [
  { path: 'userId', select: 'name email phone isActive lastLogin' },
  { path: 'parentClientId', select: 'company clientCode kind userId', populate: { path: 'userId', select: 'name' } },
]

/** The product named by a URL / query key ('envo', 'ncom'), or null. */
export function productByKey(key) {
  return PRODUCTS[String(key ?? '').toLowerCase()] ?? null
}

const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100

/**
 * What a product billed each client, from its own bills only (`<key>Id` set): a bill
 * stays a DRAFT here until it is paid in the product (lib/products/sync.js).
 * @returns {Promise<Map<string, { count, paidCount, unpaidCount, paid, unpaid, lastBillAt }>>}
 */
export async function billsByClient(product, clientIds) {
  const rows = clientIds.length
    ? await Invoice.find({ clientId: { $in: clientIds }, [product.idField]: { $ne: null } })
      .select('clientId status total paidAmount issueDate createdAt')
      .lean()
    : []
  const out = new Map()
  for (const inv of rows) {
    const key = String(inv.clientId)
    const b = out.get(key) ?? { count: 0, paidCount: 0, unpaidCount: 0, paid: 0, unpaid: 0, lastBillAt: null }
    if (inv.status === 'CANCELLED') { out.set(key, b); continue }
    b.count++
    if (inv.status === 'DRAFT') { b.unpaidCount++; b.unpaid += Number(inv.total) || 0 }
    else { b.paidCount++; b.paid += Number(inv.paidAmount) || 0 }
    const at = inv.issueDate ?? inv.createdAt
    if (at && (!b.lastBillAt || new Date(at) > new Date(b.lastBillAt))) b.lastBillAt = at
    out.set(key, b)
  }
  for (const b of out.values()) { b.paid = r2(b.paid); b.unpaid = r2(b.unpaid) }
  return out
}

const EMPTY_BILLS = { count: 0, paidCount: 0, unpaidCount: 0, paid: 0, unpaid: 0, lastBillAt: null }

/** A login the product created for the CRM (no real address behind it). */
const isPlaceholderEmail = (email) => /\.invalid$/i.test(String(email ?? ''))

/**
 * Client documents (lean, PRODUCT_USER_POPULATE) → product-user rows, contact
 * details masked for callers without pii.contact.view / pii.address.view.
 */
export function productUserRows(session, product, clients, bills) {
  return maskList(session, clients, CLIENT_PII).map(c => {
    const person = c.userId && typeof c.userId === 'object' ? c.userId : null
    const parent = c.parentClientId && typeof c.parentClientId === 'object' ? c.parentClientId : null
    const placeholder = isPlaceholderEmail(person?.email)
    return {
      id:          String(c._id ?? c.id),
      product:     product.key,
      accountId:   c[product.idField] ?? null,
      name:        c.company || c.contactPerson || person?.name || `${product.label} ${product.customerNoun} ${c[product.idField] ?? ''}`.trim(),
      isCustomer:  c.kind !== PRODUCT_USER,
      clientCode:  c.clientCode ?? null,
      email:       c.companyEmail ?? null,
      phone:       c.companyPhone ?? null,
      address:     c.address ?? null,
      bin:         c.bin ?? null,
      // FOREIGN: billed at zero rate by its product (lib/products/policy.js).
      vatRegistrationType: c.vatRegistrationType ?? null,
      // The person behind the account: a real login (verified in the product) or none.
      person:      person ? {
        name:     person.name ?? null,
        email:    placeholder ? null : (person.email ?? null),
        phone:    person.phone ?? null,
        hasLogin: !placeholder,
        isActive: person.isActive !== false,
        lastLogin: person.lastLogin ?? null,
      } : null,
      // The customer company the same person holds in the CRM, if any.
      alsoCustomer: parent && parent.kind !== PRODUCT_USER ? {
        id: String(parent._id ?? parent.id), name: parent.company || parent.userId?.name || null, clientCode: parent.clientCode ?? null,
      } : null,
      bills:       bills.get(String(c._id ?? c.id)) ?? EMPTY_BILLS,
      createdAt:   c.createdAt ?? null,
      notes:       c.notes ?? null,
    }
  })
}

/**
 * What of the CRM's own sales is on a client record (a reason it is a customer):
 * projects, quotations, combined invoices, payment links, invoices made in the CRM,
 * client payments that are not a product's. Empty ⇒ nothing.
 */
export async function crmBusinessOf(clientId) {
  const notFromProduct = Object.fromEntries(Object.values(PRODUCTS).map(p => [p.idField, null]))
  const [projects, quotations, combined, links, invoices, payments] = await Promise.all([
    Project.countDocuments({ clientId }),
    Quotation.countDocuments({ clientId }),
    CombinedInvoice.countDocuments({ clientId }),
    PaymentLink.countDocuments({ clientId }),
    Invoice.countDocuments({ clientId, ...notFromProduct }),
    ProjectPayment.countDocuments({ clientId, ...notFromProduct }),
  ])
  return [
    projects && `${projects} project${projects === 1 ? '' : 's'}`,
    quotations && `${quotations} quotation${quotations === 1 ? '' : 's'}`,
    combined && `${combined} combined invoice${combined === 1 ? '' : 's'}`,
    links && `${links} payment link${links === 1 ? '' : 's'}`,
    invoices && `${invoices} invoice${invoices === 1 ? '' : 's'} made in the CRM`,
    payments && `${payments} other client payment${payments === 1 ? '' : 's'}`,
  ].filter(Boolean)
}

export { Client }

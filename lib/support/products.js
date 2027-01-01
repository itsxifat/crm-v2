/**
 * lib/support/products.js — SERVER-ONLY: which of our products a customer uses, so they
 * can open a ticket about them. A customer uses a product when
 *   · their account in it is linked (Envo, NCOM: lib/products/catalog.js), also through the
 *     product account of the same person that the billing sync keeps beside their company;
 *   · they have an invoice for it (Configuration → Products, unit PRODUCT:<id>); or
 *   · staff ticked it on the customer's page (Client.products).
 */
import { Client, Invoice } from '@/models'
import { getConfig } from '@/lib/getConfig'
import { PRODUCT_LIST, PRODUCT_USER, OWNER_FIELDS } from '@/lib/products/catalog'

const fromCatalog = (id) => PRODUCT_LIST.find(p => p.productId === id)

/** Every product there is: [{ id, label, description, active }]. */
export async function allProducts() {
  const config = await getConfig()
  const list = (config.products ?? []).map(p => ({ id: p.id, label: p.label || p.id, description: p.description || null, active: p.active !== false }))
  for (const p of PRODUCT_LIST) if (!list.some(x => x.id === p.productId)) list.push({ id: p.productId, label: p.label, description: p.productDescription, active: true })
  return list
}

export const productName = (products, id) => (id ? products.find(p => p.id === id)?.label ?? fromCatalog(id)?.label ?? id : null)

/** [{ id, label, description, from: 'ACCOUNT' | 'INVOICE' | 'STAFF' }] */
export async function productsOf(clientId) {
  const client = await Client.findById(clientId).select(`userId products ${OWNER_FIELDS}`).lean()
  if (!client) return []
  const [accounts, units, splits, products] = await Promise.all([
    Client.find({ parentClientId: client._id, userId: client.userId, kind: PRODUCT_USER }).select(OWNER_FIELDS).lean(),
    Invoice.distinct('unit', { clientId: client._id, status: { $nin: ['DRAFT', 'CANCELLED'] }, unit: /^PRODUCT:/ }),
    Invoice.distinct('unitSplits.unit', { clientId: client._id, status: { $nin: ['DRAFT', 'CANCELLED'] }, 'unitSplits.unit': /^PRODUCT:/ }),
    allProducts(),
  ])
  const from = new Map()
  for (const id of client.products ?? []) from.set(id, 'STAFF')
  for (const u of [...units, ...splits]) if (String(u).startsWith('PRODUCT:')) from.set(String(u).slice(8), 'INVOICE')
  for (const p of PRODUCT_LIST) if ([client, ...accounts].some(c => Number(c[p.idField]) > 0)) from.set(p.productId, 'ACCOUNT')
  return products.filter(p => from.has(p.id) && (p.active || from.get(p.id) === 'ACCOUNT')).map(({ id, label, description }) => ({ id, label, description, from: from.get(id) }))
}

'use client'

import { useState, useEffect, useCallback } from 'react'
import { useParams, useRouter } from 'next/navigation'
import Link from 'next/link'
import toast from 'react-hot-toast'
import { FileText, Wallet, Clock, UserCheck, Users, ArrowRightLeft } from 'lucide-react'
import TkAmt from '@/components/ui/TkAmt'
import Button from '@/components/ui/Button'
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/Card'
import PageHeader from '@/components/ui/PageHeader'
import Badge from '@/components/ui/Badge'
import StatsCard from '@/components/ui/StatsCard'
import EmptyState from '@/components/ui/EmptyState'
import { PageLoader } from '@/components/ui/LoadingSpinner'
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from '@/components/ui/Table'
import { usePermission } from '@/components/auth/Can'
import { Input, NativeSelect, Label } from '@/components/ui/Input'
import { PRODUCTS } from '@/lib/products/catalog'
import { FilteredList } from '@/components/ui/ListFilters'

const fmtDate = (d) => d ? new Date(d).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'Asia/Dhaka' }) : '—'
const humanize = (s) => { const t = String(s ?? '').replace(/_/g, ' ').toLowerCase(); return t ? t[0].toUpperCase() + t.slice(1) : '—' }

// A product's bill stays a DRAFT here until it is paid in the product (lib/products/sync.js).
const BILL_STATUS = {
  DRAFT:          { label: 'Unpaid',   variant: 'warning' },
  PAID:           { label: 'Paid',     variant: 'success' },
  PARTIALLY_PAID: { label: 'Part paid', variant: 'warning' },
  CANCELLED:      { label: 'Void',     variant: 'default' },
}

const VAT_TYPES = [
  { value: '',             label: 'Not set (VAT registered or not)' },
  { value: 'REGISTERED',   label: 'VAT registered' },
  { value: 'TURNOVER',     label: 'Turnover tax' },
  { value: 'UNREGISTERED', label: 'Not registered' },
  { value: 'FOREIGN',      label: 'Foreign — billed at zero rate' },
]

/** The VAT identity of a product user: the one thing set in the CRM, not in the product. */
function VatCard({ data, product, canEdit, onSaved }) {
  const [type, setType] = useState(data.vatRegistrationType ?? '')
  const [bin,  setBin]  = useState(data.bin ?? '')
  const [saving, setSaving] = useState(false)
  const dirty = type !== (data.vatRegistrationType ?? '') || bin.trim() !== (data.bin ?? '')
  async function save() {
    setSaving(true)
    try {
      const res  = await fetch(`/api/product-users/${data.id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ tax: { vatRegistrationType: type || null, bin: bin.trim() || null } }) })
      const json = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(json.error || 'Could not save')
      toast.success('VAT details saved')
      onSaved()
    } catch (err) { toast.error(err.message) } finally { setSaving(false) }
  }
  return (
    <Card>
      <CardHeader><CardTitle>VAT</CardTitle></CardHeader>
      <CardContent className="space-y-3">
        <div>
          <Label>VAT status</Label>
          <NativeSelect value={type} onChange={e => setType(e.target.value)} disabled={!canEdit}>
            {VAT_TYPES.map(t => <option key={t.value} value={t.value}>{t.label}</option>)}
          </NativeSelect>
          <p className="mt-1.5 text-xs text-muted-foreground">Foreign: {product.label} bills this {product.customerNoun} at zero rate.</p>
        </div>
        <div>
          <Label>BIN</Label>
          <Input value={bin} onChange={e => setBin(e.target.value)} placeholder="000123456-0101" disabled={!canEdit} />
          <p className="mt-1.5 text-xs text-muted-foreground">Printed on its VAT invoices (Mushak-6.3).</p>
        </div>
        {canEdit && <Button onClick={save} loading={saving} disabled={!dirty}>Save</Button>}
      </CardContent>
    </Card>
  )
}

function InfoRow({ label, value }) {
  return (
    <div className="grid grid-cols-[minmax(0,8rem)_1fr] gap-3 py-1.5 text-sm">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="min-w-0 break-words text-gray-900">{value || <span className="text-gray-300">—</span>}</dd>
    </div>
  )
}

/** One Envo / NCOM user: who it is, what its product billed it, the payments received. */
export default function ProductUserPage() {
  const { product: key, id } = useParams()
  const router = useRouter()
  const product = PRODUCTS[String(key ?? '').toLowerCase()] ?? null
  const { can } = usePermission()
  const [data,    setData]    = useState(null)
  const [loading, setLoading] = useState(true)
  const [moving,  setMoving]  = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const res  = await fetch(`/api/product-users/${id}`)
      const json = await res.json()
      if (!res.ok) throw new Error(json.error)
      // The record's own product decides the address (a stale /envo/ link to an NCOM workspace).
      if (json.data.product !== key) { router.replace(`/admin/products/${json.data.product}/users/${id}`); return }
      setData(json.data)
    } catch (err) {
      toast.error(err.message ?? 'Failed to load')
    } finally {
      setLoading(false)
    }
  }, [id, key, router])

  useEffect(() => { load() }, [load])

  async function move(kind) {
    const label = product?.label ?? 'product'
    const question = kind === 'CUSTOMER'
      ? `Move ${data.name} to Customers? Do this when they start buying your own services (projects, quotations). Their ${label} ${data.productNoun} and bills stay linked.`
      : `Move ${data.name} back to ${label} users? It will no longer be listed as a customer.`
    if (!confirm(question)) return
    setMoving(true)
    try {
      const res  = await fetch(`/api/product-users/${id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ kind }) })
      const json = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(json.error || 'Could not move it')
      toast.success(kind === 'CUSTOMER' ? 'Moved to Customers' : `Moved to ${label} users`)
      load()
    } catch (err) {
      toast.error(err.message)
    } finally {
      setMoving(false)
    }
  }

  if (!product) return <EmptyState icon={Users} title="Unknown product" />
  if (loading && !data) return <PageLoader />
  if (!data) return <EmptyState icon={Users} title={`${product.label} user not found`} action={<Button variant="outline" href={`/admin/products/${product.key}/users`}>Back to {product.label} users</Button>} />

  const canMove = can('sales.customers.update')
  const noun = data.productNoun

  return (
    <div className="space-y-6">
      <PageHeader
        back={`/admin/products/${product.key}/users`}
        backLabel={`${product.label} users`}
        title={data.name}
        meta={<>
          <span className="rounded-full bg-sky-50 px-2 py-0.5 text-xs font-medium text-sky-700 ring-1 ring-inset ring-sky-200">{product.label} user</span>
          {data.isCustomer && <Badge variant="purple">Also a customer</Badge>}
        </>}
        description={<>
          {product.label} {noun} #{data.accountId}
          {data.alsoCustomer && <> · also customer <Link href={`/admin/clients/${data.alsoCustomer.id}`} className="text-gray-700 underline-offset-4 hover:underline">{data.alsoCustomer.name ?? data.alsoCustomer.clientCode}</Link></>}
          {data.isCustomer && <> · <Link href={`/admin/clients/${data.id}`} className="text-gray-700 underline-offset-4 hover:underline">open as customer</Link></>}
        </>}
        actions={canMove ? (
          data.isCustomer ? (
            <Button variant="outline" onClick={() => move('PRODUCT_USER')} loading={moving}>{!moving && <ArrowRightLeft />} Move to {product.label} users only</Button>
          ) : (
            <Button variant="outline" onClick={() => move('CUSTOMER')} loading={moving}>{!moving && <UserCheck />} Make a customer</Button>
          )
        ) : null}
      />

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatsCard title="Bills" value={data.bills.count} icon={FileText} />
        <StatsCard title="Paid to date" value={<TkAmt value={data.bills.paid} />} icon={Wallet} />
        <StatsCard title="Unpaid" value={data.bills.unpaidCount ? <TkAmt value={data.bills.unpaid} /> : '—'} icon={Clock} color="yellow" />
        <StatsCard title="Last bill" value={fmtDate(data.bills.lastBillAt)} icon={FileText} />
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-1">
        <Card>
          <CardHeader><CardTitle>{product.label} {noun}</CardTitle></CardHeader>
          <CardContent>
            <dl>
              <InfoRow label="Name" value={data.name} />
              <InfoRow label={`${humanize(noun)} no.`} value={`#${data.accountId}`} />
              <InfoRow label="Email" value={data.email} />
              <InfoRow label="Phone" value={data.phone} />
              <InfoRow label="Address" value={data.address} />
              <InfoRow label="Person" value={data.person?.hasLogin
                ? <>{data.person.name}{data.person.email ? ` · ${data.person.email}` : ''}</>
                : 'Only known to ' + product.label} />
              <InfoRow label="In the CRM since" value={fmtDate(data.createdAt)} />
            </dl>
            <p className="mt-3 text-xs text-muted-foreground">
              {product.label} keeps these details current: change them in {product.label}, not here.
            </p>
          </CardContent>
        </Card>
        <VatCard key={`${data.vatRegistrationType}-${data.bin}`} data={data} product={product} canEdit={canMove} onSaved={load} />
        </div>

        <Card className="overflow-hidden lg:col-span-2">
          <CardHeader><CardTitle>Bills from {product.label}</CardTitle></CardHeader>
          {data.invoices.length === 0 ? (
            <CardContent><p className="text-sm text-muted-foreground">No bills yet.</p></CardContent>
          ) : (
            <FilteredList rows={data.invoices} text={i => [i.invoiceNumber, humanize(i.status), i.total]} date={i => i.issueDate} placeholder="Bill number…" dateLabel="Issued any day">{shown => (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Bill</TableHead>
                    <TableHead>Date</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right">Amount</TableHead>
                    <TableHead>Paid on</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {shown.map(inv => {
                    const st = BILL_STATUS[inv.status] ?? { label: humanize(inv.status), variant: 'default' }
                    return (
                      <TableRow key={inv.id}>
                        <TableCell>
                          <Link href={`/admin/invoices/${inv.id}`} className="font-mono text-[13px] font-medium text-gray-900 underline-offset-4 hover:underline">{inv.invoiceNumber}</Link>
                        </TableCell>
                        <TableCell className="whitespace-nowrap text-xs text-muted-foreground">{fmtDate(inv.issueDate)}</TableCell>
                        <TableCell><Badge variant={st.variant} dot>{st.label}</Badge></TableCell>
                        <TableCell className="text-right tabular-nums font-medium text-gray-900"><TkAmt value={inv.total} decimals={2} /></TableCell>
                        <TableCell className="whitespace-nowrap text-xs text-muted-foreground">{inv.status === 'PAID' ? fmtDate(inv.paidAt) : '—'}</TableCell>
                      </TableRow>
                    )
                  })}
                </TableBody>
              </Table>
            )}</FilteredList>
          )}
        </Card>
      </div>

      <Card className="overflow-hidden">
        <CardHeader><CardTitle>Payments received</CardTitle></CardHeader>
        {data.payments.length === 0 ? (
          <CardContent><p className="text-sm text-muted-foreground">No payments yet.</p></CardContent>
        ) : (
          <FilteredList rows={data.payments} text={p => [p.invoice?.invoiceNumber, humanize(p.method), p.channel, p.txnId, humanize(p.status), p.amount]} date={p => p.paymentDate} placeholder="Bill, method or ledger no.…" dateLabel="Paid any day">{shown => (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Date</TableHead>
                  <TableHead>Bill</TableHead>
                  <TableHead>Method</TableHead>
                  <TableHead>Ledger</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Amount</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {shown.map(p => (
                  <TableRow key={p.id}>
                    <TableCell className="whitespace-nowrap text-xs text-muted-foreground">{fmtDate(p.paymentDate)}</TableCell>
                    <TableCell>
                      {p.invoice ? <Link href={`/admin/invoices/${p.invoice.id}`} className="font-mono text-[13px] text-gray-900 underline-offset-4 hover:underline">{p.invoice.invoiceNumber}</Link> : '—'}
                    </TableCell>
                    <TableCell className="text-[13px]">{humanize(p.method)}{p.channel ? <span className="block text-xs text-muted-foreground">{humanize(p.channel)}</span> : null}</TableCell>
                    <TableCell className="font-mono text-xs text-muted-foreground">{p.txnId ?? '—'}</TableCell>
                    <TableCell><Badge variant={p.status === 'CONFIRMED' ? 'success' : p.status === 'PENDING_CONFIRMATION' ? 'warning' : 'default'}>{humanize(p.status)}</Badge></TableCell>
                    <TableCell className="text-right tabular-nums font-medium text-gray-900"><TkAmt value={p.amount} decimals={2} /></TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}</FilteredList>
        )}
      </Card>
    </div>
  )
}

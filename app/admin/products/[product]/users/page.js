'use client'

import { useState, useEffect, useCallback } from 'react'
import { useParams } from 'next/navigation'
import Link from 'next/link'
import toast from 'react-hot-toast'
import { Users, Wallet, Clock, UserCheck, Phone, Mail } from 'lucide-react'
import SearchInput from '@/components/ui/SearchInput'
import Pagination from '@/components/ui/Pagination'
import TkAmt from '@/components/ui/TkAmt'
import { Card } from '@/components/ui/Card'
import PageHeader from '@/components/ui/PageHeader'
import Badge from '@/components/ui/Badge'
import StatsCard from '@/components/ui/StatsCard'
import EmptyState from '@/components/ui/EmptyState'
import { PageLoader } from '@/components/ui/LoadingSpinner'
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from '@/components/ui/Table'
import { PRODUCTS } from '@/lib/products/catalog'
import DateRange from '@/components/ui/DateRange'
import { NO_RANGE, addRange } from '@/lib/dateRange'

const fmt = (n) => `৳ ${Number(n || 0).toLocaleString('en-BD', { maximumFractionDigits: 0 })}`
const fmtDate = (d) => d ? new Date(d).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'Asia/Dhaka' }) : '—'

/**
 * Products → Envo users / NCOM users: the accounts of one of our products, managed
 * as its users — not as customers. Customers of the CRM's own sales who also hold
 * an account are listed with a "Customer" badge.
 */
export default function ProductUsersPage() {
  const { product: key } = useParams()
  const product = PRODUCTS[String(key ?? '').toLowerCase()] ?? null
  const [rows,    setRows]    = useState([])
  const [stats,   setStats]   = useState(null)
  const [meta,    setMeta]    = useState({ page: 1, pages: 1, total: 0 })
  const [loading, setLoading] = useState(true)
  const [search,  setSearch]  = useState('')
  const [page,    setPage]    = useState(1)
  const [range, setRange] = useState(NO_RANGE)

  const load = useCallback(async () => {
    if (!product) return
    setLoading(true)
    try {
      const params = new URLSearchParams({ product: product.key, page, limit: 25 })
      addRange(params, range)
      if (search) params.set('search', search)
      const res  = await fetch(`/api/product-users?${params}`)
      const json = await res.json()
      if (!res.ok) throw new Error(json.error)
      setRows(json.data ?? [])
      setMeta(json.meta ?? { page: 1, pages: 1, total: 0 })
      setStats(json.stats ?? null)
    } catch (err) {
      toast.error(err.message ?? `Failed to load ${product.label} users`)
    } finally {
      setLoading(false)
    }
  }, [product, page, search, range])

  useEffect(() => { load() }, [load])

  if (!product) return <EmptyState icon={Users} title="Unknown product" />
  const noun = product.customerNoun

  return (
    <div className="space-y-6">
      <PageHeader
        title={`${product.label} users`}
        description={`Everyone with an ${product.label} ${noun} (${product.productDescription}). They are users of ${product.label}, billed and paid there — not customers.`}
      />

      {stats && (
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          <StatsCard title={`${product.label} users`} value={stats.users} icon={Users} />
          <StatsCard title="Paid to date" value={fmt(stats.paid)} icon={Wallet} />
          <StatsCard title="Unpaid bills" value={stats.unpaidBills ? `${stats.unpaidBills} · ${fmt(stats.unpaid)}` : '0'} icon={Clock} color="yellow" />
          <StatsCard title="Also customers" value={stats.alsoCustomers} icon={UserCheck} />
        </div>
      )}

      <Card className="overflow-hidden">
        <div className="flex flex-wrap items-center gap-2 border-b border-gray-100 p-3">
          <SearchInput
            value={search}
            onChange={(v) => { setSearch(v); setPage(1) }}
            placeholder={`Name, email, phone or ${noun} no.`}
            className="w-full sm:w-72"
          />
          <DateRange value={range} onChange={r => { setRange(r); setPage(1) }} label="Added any day" />
          <span className="ml-auto text-[13px] text-muted-foreground tabular-nums">{meta.total} user{meta.total === 1 ? '' : 's'}</span>
        </div>

        {loading ? (
          <PageLoader />
        ) : rows.length === 0 ? (
          <EmptyState
            icon={Users}
            title={search || range.from || range.to ? 'No results' : `No ${product.label} users yet`}
            description={search || range.from || range.to ? 'Try adjusting your filters.' : `They appear here when ${product.label} sends their first bill.`}
          />
        ) : (
          <Table className="min-w-[980px]">
            <TableHeader>
              <TableRow>
                <TableHead>User</TableHead>
                <TableHead>Contact</TableHead>
                <TableHead className="text-center">Bills</TableHead>
                <TableHead className="text-right">Paid</TableHead>
                <TableHead className="text-right">Unpaid</TableHead>
                <TableHead>Last bill</TableHead>
                <TableHead>Since</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map(u => (
                <TableRow key={u.id}>
                  <TableCell>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Link href={`/admin/products/${product.key}/users/${u.id}`} className="font-medium text-gray-900 underline-offset-4 hover:underline">
                        {u.name}
                      </Link>
                      {u.isCustomer && <Badge variant="purple">Customer</Badge>}
                    </div>
                    <p className="mt-0.5 text-xs text-muted-foreground tabular-nums">
                      {product.label} {noun} #{u.accountId}
                      {u.alsoCustomer && <> · also customer <Link href={`/admin/clients/${u.alsoCustomer.id}`} className="text-gray-700 underline-offset-4 hover:underline">{u.alsoCustomer.name ?? u.alsoCustomer.clientCode}</Link></>}
                    </p>
                  </TableCell>
                  <TableCell className="text-xs text-gray-600">
                    {u.email && <p className="flex items-center gap-1.5"><Mail className="size-3.5 text-gray-400" />{u.email}</p>}
                    {u.phone && <p className="mt-0.5 flex items-center gap-1.5 tabular-nums"><Phone className="size-3.5 text-gray-400" />{u.phone}</p>}
                    {!u.email && !u.phone && <span className="text-gray-300">—</span>}
                  </TableCell>
                  <TableCell className="text-center tabular-nums">
                    <p className="font-medium text-gray-900">{u.bills.count}</p>
                    {u.bills.unpaidCount > 0 && <p className="text-xs text-amber-700">{u.bills.unpaidCount} unpaid</p>}
                  </TableCell>
                  <TableCell className="text-right tabular-nums font-medium text-gray-900">
                    {u.bills.paid > 0 ? <TkAmt value={u.bills.paid} /> : <span className="text-gray-300">—</span>}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {u.bills.unpaid > 0 ? <TkAmt value={u.bills.unpaid} className="font-medium text-amber-600" /> : <span className="text-gray-300">—</span>}
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-xs text-muted-foreground">{fmtDate(u.bills.lastBillAt)}</TableCell>
                  <TableCell className="whitespace-nowrap text-xs text-muted-foreground">{fmtDate(u.createdAt)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}

        {meta.pages > 1 && (
          <div className="border-t border-gray-100 px-4 py-3">
            <Pagination page={meta.page} pages={meta.pages} onChange={setPage} />
          </div>
        )}
      </Card>
    </div>
  )
}

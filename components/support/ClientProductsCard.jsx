'use client'

import { useState } from 'react'
import Link from 'next/link'
import toast from 'react-hot-toast'
import { LifeBuoy } from 'lucide-react'
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/Card'
import { buttonVariants } from '@/components/ui/Button'
import { cn } from '@/lib/utils'
import { call, useLive } from './api'

const WHY = { ACCOUNT: 'Their account is linked', INVOICE: 'They were invoiced for it' }

/** Which of our products a customer uses: what they can open support tickets about. */
export default function ClientProductsCard({ clientId, name }) {
  const { data, error, setData } = useLive(`/api/clients/${clientId}/products`)
  const [busy, setBusy] = useState(false)
  const list = data?.data

  async function toggle(p) {
    setBusy(true)
    const products = list.products.filter(x => (x.id === p.id ? !p.from : x.from === 'STAFF')).map(x => x.id)
    try { setData(await call(`/api/clients/${clientId}/products`, { method: 'PUT', body: { products } })) }
    catch (err) { toast.error(err.message) } finally { setBusy(false) }
  }

  if (error && !data) return null        // no right to see customers' records
  return (
    <Card>
      <CardHeader>
        <div><CardTitle>Products and support</CardTitle><CardDescription>They can open tickets about the ticked products</CardDescription></div>
        <CardAction><Link href={`/admin/support?${new URLSearchParams({ clientId, name: name ?? '' })}`} className={buttonVariants({ variant: 'outline', size: 'xs' })}><LifeBuoy /> Tickets</Link></CardAction>
      </CardHeader>
      <CardContent>
        {!list ? <div className="h-9 animate-pulse rounded-lg bg-gray-100" /> : !list.products.length ? <p className="text-sm text-muted-foreground">There are no products in Configuration yet.</p> : (
          <div className="flex flex-wrap gap-2">
            {list.products.map(p => {
              const fixed = p.from && p.from !== 'STAFF'
              return (
                <label key={p.id} title={WHY[p.from]} className={cn('inline-flex items-center gap-2 rounded-lg border px-3 py-1.5 text-sm transition-colors', p.from ? 'border-gray-300 bg-gray-50 text-gray-900' : 'border-gray-200 text-gray-600', fixed || !list.canEdit ? 'cursor-default' : 'cursor-pointer hover:border-gray-400')}>
                  <input type="checkbox" checked={!!p.from} disabled={busy || fixed || !list.canEdit} onChange={() => toggle(p)} className="size-4 rounded border-gray-300 text-gray-900 focus:ring-ring/50 disabled:opacity-60" />
                  {p.label}
                </label>
              )
            })}
          </div>
        )}
      </CardContent>
    </Card>
  )
}

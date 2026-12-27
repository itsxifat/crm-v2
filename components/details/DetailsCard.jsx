'use client'

import { useCallback, useEffect, useState } from 'react'
import toast from 'react-hot-toast'
import { Link2, Send } from 'lucide-react'
import Button from '@/components/ui/Button'
import { Card, CardTitle } from '@/components/ui/Card'
import { LinkProgress, PayoutRows, copyDetailsLink, sendDetailsLinks } from './shared'

/**
 * On an employee's, freelancer's or agency's profile: where they are paid, what is
 * missing, and the link that lets them fill it in or change it.
 * @param {'EMPLOYEE'|'FREELANCER'|'AGENCY'} kind
 */
export default function DetailsCard({ kind, id }) {
  const [d, setD] = useState(null)
  const [error, setError] = useState(null)
  const [sending, setSending] = useState(false)

  const load = useCallback(async () => {
    try {
      const res = await fetch(`/api/details-requests/person?kind=${kind}&id=${id}`)
      const j = await res.json()
      if (!res.ok) throw new Error(j.error)
      setD(j.data); setError(null)
    } catch (err) { setError(err.message || 'Could not load') }
  }, [kind, id])
  useEffect(() => { load() }, [load])

  async function send() {
    setSending(true)
    try {
      const { results } = await sendDetailsLinks([d])
      if (results[0].ok) toast.success('Sent on WhatsApp')
      else toast.error(results[0].error, { duration: 7000 })
      load()
    } catch (err) { toast.error(err.message) } finally { setSending(false) }
  }

  if (error) return <Card className="p-5"><CardTitle>Payout details</CardTitle><p className="mt-2 text-sm text-muted-foreground">{error}. <button type="button" onClick={load} className="font-medium text-gray-900 underline underline-offset-4">Try again</button></p></Card>
  if (!d) return <Card className="h-40 animate-pulse bg-gray-50" aria-label="Loading payout details" />

  const others = d.missing.map((k, i) => [k, d.missingLabels[i]]).filter(([k]) => k !== 'payout').map(x => x[1])
  return (
    <Card>
      <div className="space-y-4 p-5">
        <CardTitle>Payout details</CardTitle>
        {d.payout ? <PayoutRows payout={d.payout} /> : <p className="text-sm text-gray-700">No payout details on file.</p>}
        {others.length > 0 && <p className="text-sm text-amber-700">Also missing: {others.join(', ')}</p>}
      </div>
      {(d.canSend || d.progress.state !== 'NONE') && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-gray-100 px-5 py-3">
          <LinkProgress progress={d.progress} />
          {d.canSend && (
            <div className="flex flex-wrap gap-2">
              {d.canCopy && <Button variant="outline" size="sm" onClick={async () => { if (await copyDetailsLink(d)) load() }}><Link2 /> Copy link</Button>}
              <Button size="sm" loading={sending} disabled={!d.number} title={d.number ? `WhatsApp ${d.number}` : 'No mobile number on file'} onClick={send}>
                {!sending && <Send />} {d.missing.length ? 'Ask for missing details' : 'Ask to check details'}
              </Button>
            </div>
          )}
        </div>
      )}
    </Card>
  )
}

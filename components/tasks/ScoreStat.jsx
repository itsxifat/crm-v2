'use client'

import Link from 'next/link'
import { addRange } from '@/lib/dateRange'
import { thisPeriod } from './Performance'
import { toneText } from './bits'
import { useLive } from './api'

/** An employee's score of the last 30 days, for their profile. Opens the details. */
export default function ScoreStat({ employeeId }) {
  const { data } = useLive(`/api/work/performance/${employeeId}?${addRange(new URLSearchParams(), thisPeriod())}`)
  const r = data?.data.result
  return (
    <Link href={`/admin/tasks/performance/${employeeId}`} className="group rounded-md outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50" title="Last 30 days">
      <p className={`text-2xl font-semibold tracking-tight ${r ? toneText(r.score) : 'text-gray-300'}`}>{r ? r.score ?? 'None' : '…'}</p>
      <p className="text-xs text-muted-foreground group-hover:text-gray-900 group-hover:underline">Task score</p>
    </Link>
  )
}

'use client'

import { Fragment, useEffect, useRef } from 'react'
import { isSameDay } from 'date-fns'
import { Check, Loader2, Lock, Mail, MailWarning } from 'lucide-react'
import Avatar from '@/components/ui/Avatar'
import { cn } from '@/lib/utils'
import { KIND } from '@/lib/support/constants'
import { SentFiles } from './Files'
import { when } from './bits'

/** Text with its line breaks and working links; never HTML. */
function Text({ children }) {
  const parts = String(children).split(/(https?:\/\/[^\s<>"']+)/g)
  return (
    <p className="whitespace-pre-wrap break-words text-sm leading-relaxed">
      {parts.map((p, i) => {
        if (i % 2 === 0) return p
        const tail = /[.,;:!?)\]]+$/.exec(p)?.[0] ?? '', href = tail ? p.slice(0, -tail.length) : p
        return <Fragment key={i}><a href={href} target="_blank" rel="noopener noreferrer nofollow" className="break-all underline underline-offset-2 hover:no-underline">{href}</a>{tail}</Fragment>
      })}
    </p>
  )
}

function EmailState({ email, onRetry }) {
  if (!email) return null
  if (email.state === 'SENDING') return <span className="inline-flex items-center gap-1"><Loader2 className="size-3 animate-spin" /> Emailing</span>
  if (email.state === 'SENT' && !email.error) return <span className="inline-flex items-center gap-1" title={when(email.at)}><Mail className="size-3" /> Emailed</span>
  return (
    <span className="inline-flex items-center gap-1 text-red-600">
      <MailWarning className="size-3" /> Email: {email.error || 'not sent'}
      {onRetry && <button type="button" onClick={onRetry} className="font-medium underline underline-offset-2 hover:no-underline">Send again</button>}
    </span>
  )
}

/**
 * The messages of a ticket. `side` is whose screen this is: their own messages sit on the
 * right. The team also sees its notes (amber) and what happened in between (small lines).
 */
export default function Conversation({ messages, side, onEmail }) {
  const end = useRef(null), count = useRef(0)
  // Follow the conversation when something is added, not on every refresh.
  useEffect(() => {
    const written = messages.filter(m => m.kind !== 'EVENT').length
    if (count.current && written > count.current) end.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
    count.current = written
  }, [messages])

  return (
    <div className="space-y-4">
      {messages.map((m, i) => {
        const day = i === 0 || !isSameDay(new Date(messages[i - 1].createdAt), new Date(m.createdAt))
        const note = m.kind === 'NOTE', right = side === 'TEAM' ? m.team : m.mine
        return (
          <Fragment key={m.id}>
            {day && <div className="flex items-center gap-3 text-xs text-gray-400"><span className="h-px flex-1 bg-gray-100" />{when(m.createdAt, { time: false })}<span className="h-px flex-1 bg-gray-100" /></div>}
            {m.kind === 'EVENT' ? (
              <p className="px-4 text-center text-xs text-muted-foreground"><span className="font-medium text-gray-600">{m.name}</span> {m.body} · {when(m.createdAt)}</p>
            ) : (
              <div className={cn('flex gap-2.5', right && 'flex-row-reverse')}>
                <Avatar name={m.name} size="sm" className="mt-0.5" />
                <div className={cn('flex min-w-0 max-w-[85%] flex-col gap-1', right ? 'items-end' : 'items-start')}>
                  <p className={cn('flex flex-wrap items-center gap-x-1.5 text-xs text-muted-foreground', right && 'justify-end')}>
                    <span className="font-medium text-gray-900">{m.mine ? 'You' : m.name}</span>
                    {side === 'TEAM' && <span>{m.team ? [KIND[m.authorKind]?.label ?? 'Team', m.firm].filter(Boolean).join(' · ') : 'Customer'}</span>}
                    {side === 'CLIENT' && m.team && <span>Support</span>}
                    <span>{when(m.createdAt)}</span>
                  </p>
                  {m.body && (
                    <div className={cn('rounded-2xl px-3.5 py-2.5', right ? 'rounded-tr-md' : 'rounded-tl-md',
                      note ? 'border border-amber-200 bg-amber-50 text-amber-950' : right ? 'bg-gray-900 text-white' : 'bg-gray-100 text-gray-900')}>
                      <Text>{m.body}</Text>
                    </div>
                  )}
                  <SentFiles files={m.files} className={cn(right && 'flex flex-col items-end')} />
                  {(note || m.email) && (
                    <p className="text-xs text-muted-foreground">
                      {note ? <span className="inline-flex items-center gap-1 text-amber-700"><Lock className="size-3" /> Team note, the customer doesn&apos;t see it</span> : <EmailState email={m.email} onRetry={onEmail && (() => onEmail(m))} />}
                    </p>
                  )}
                </div>
              </div>
            )}
          </Fragment>
        )
      })}
      <div ref={end} />
    </div>
  )
}

export const SolvedLine = ({ children }) => <p className="flex items-center justify-center gap-1.5 rounded-lg bg-emerald-50 px-4 py-2.5 text-center text-[13px] text-emerald-800"><Check className="size-4 shrink-0" />{children}</p>

'use client'

import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { addDays, addMonths, endOfMonth, endOfWeek, format, isSameMonth, isValid, parse, startOfMonth, startOfWeek } from 'date-fns'
import { CalendarRange, ChevronLeft, ChevronRight, X } from 'lucide-react'
import { cn } from '@/lib/utils'
import { rangePresets } from '@/lib/dateRange'

const DAYS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa']
const W = 424, H = 356
const ymd  = (d) => format(d, 'yyyy-MM-dd')
const read = (s) => { const d = s ? parse(s, 'yyyy-MM-dd', new Date()) : null; return d && isValid(d) ? d : null }

export function rangeLabel({ from, to } = {}) {
  const hit = rangePresets().find(p => p.from === from && p.to === to)
  if (hit) return hit.label
  const year = new Date().getFullYear()
  const f = (s) => { const d = read(s); return d ? format(d, d.getFullYear() === year ? 'd MMM' : 'd MMM yyyy') : '' }
  if (from && to) return from === to ? f(from) : `${f(from)} – ${f(to)}`
  return from ? `From ${f(from)}` : to ? `Until ${f(to)}` : ''
}

/**
 * Date range for a list: quick choices plus a calendar (first click = from, second = to).
 *   <DateRange value={{ from, to }} onChange={setRange} />   days are 'YYYY-MM-DD' or ''
 * `label` says which date it filters ("Due date"); shown while nothing is picked.
 */
export default function DateRange({ value, onChange, label = 'Any date', size = 'md', align = 'left', className }) {
  const { from = '', to = '' } = value ?? {}
  const active = !!(from || to)
  const [open, setOpen]   = useState(false)
  const [start, setStart] = useState('')          // first click, waiting for the second
  const [hover, setHover] = useState('')
  const [month, setMonth] = useState(() => read(to || from) ?? new Date())
  const [pos, setPos]     = useState({ top: 0, left: 0, sheet: false })
  const btn = useRef(null), pop = useRef(null)

  function show() {
    const r = btn.current.getBoundingClientRect()
    const sheet = window.innerWidth < 640
    let top = r.bottom + 6
    if (top + H > window.innerHeight - 8) top = Math.max(8, r.top - H - 6)
    const left = Math.min(Math.max(8, align === 'right' ? r.right - W : r.left), window.innerWidth - W - 8)
    setPos({ top, left, sheet }); setStart(''); setHover(''); setMonth(read(to || from) ?? new Date()); setOpen(true)
  }

  useEffect(() => {
    if (!open) return undefined
    const away = (e) => { if (!pop.current?.contains(e.target) && !btn.current?.contains(e.target)) setOpen(false) }
    const esc  = (e) => { if (e.key === 'Escape') { e.stopPropagation(); setOpen(false); btn.current?.focus() } }
    // A fixed popup would stay behind when the page moves under it.
    const moved = (e) => { if (!pop.current?.contains(e.target)) setOpen(false) }
    document.addEventListener('mousedown', away)
    document.addEventListener('keydown', esc)
    window.addEventListener('resize', moved)
    if (!pos.sheet) window.addEventListener('scroll', moved, true)
    return () => {
      document.removeEventListener('mousedown', away); document.removeEventListener('keydown', esc)
      window.removeEventListener('resize', moved); window.removeEventListener('scroll', moved, true)
    }
  }, [open, pos.sheet])

  const done = (next) => { onChange?.(next); setOpen(false) }
  function pick(day) {
    const k = ymd(day)
    if (!start) { setStart(k); setHover(k); return }
    done(k < start ? { from: k, to: start } : { from: start, to: k })
  }

  const a = start ? (hover && hover < start ? hover : start) : from
  const b = start ? (hover && hover > start ? hover : start) : to
  const days = []
  for (let d = startOfWeek(startOfMonth(month)), end = endOfWeek(endOfMonth(month)); d <= end; d = addDays(d, 1)) days.push(d)
  const today = ymd(new Date())

  const body = (
    <div className="flex flex-col sm:flex-row">
      <div className="flex gap-1 overflow-x-auto border-b border-gray-100 p-2 scrollbar-none sm:w-32 sm:shrink-0 sm:flex-col sm:border-b-0 sm:border-r">
        {rangePresets().map(p => (
          <button key={p.label} type="button" onClick={() => done({ from: p.from, to: p.to })}
            className={cn('shrink-0 whitespace-nowrap rounded-md px-2.5 py-1.5 text-left text-[13px] transition-colors hover:bg-gray-100',
              p.from === from && p.to === to ? 'bg-gray-100 font-medium text-gray-900' : 'text-gray-600')}>
            {p.label}
          </button>
        ))}
      </div>
      <div className="min-w-0 flex-1 p-3">
        <div className="mb-3 flex items-center justify-between">
          <button type="button" aria-label="Previous month" onClick={() => setMonth(m => addMonths(m, -1))} className="inline-flex size-7 items-center justify-center rounded-md border border-gray-200 text-gray-500 hover:bg-gray-50 hover:text-gray-900"><ChevronLeft className="size-4" /></button>
          <span className="text-sm font-semibold text-gray-900">{format(month, 'MMMM yyyy')}</span>
          <button type="button" aria-label="Next month" onClick={() => setMonth(m => addMonths(m, 1))} className="inline-flex size-7 items-center justify-center rounded-md border border-gray-200 text-gray-500 hover:bg-gray-50 hover:text-gray-900"><ChevronRight className="size-4" /></button>
        </div>
        <div className="mb-1 grid grid-cols-7">{DAYS.map(d => <div key={d} className="py-1 text-center text-[11px] font-medium text-gray-400">{d}</div>)}</div>
        <div className="grid grid-cols-7 gap-y-0.5" onMouseLeave={() => setHover(start)}>
          {days.map(d => {
            const k = ymd(d)
            const edge = k === a || k === b
            const within = a && b ? k > a && k < b : a ? k > a && !start : b ? k < b : false
            return (
              <button key={k} type="button" aria-label={format(d, 'd MMMM yyyy')} aria-pressed={edge} onMouseEnter={() => start && setHover(k)} onClick={() => pick(d)}
                className={cn('h-9 w-full text-[13px] tabular-nums transition-colors',
                  edge ? 'rounded-md bg-gray-900 font-medium text-white' : within ? 'bg-gray-100 text-gray-900' : cn('rounded-md hover:bg-gray-100', isSameMonth(d, month) ? 'text-gray-800' : 'text-gray-300'),
                  k === today && !edge && 'font-semibold underline underline-offset-4')}>
                {d.getDate()}
              </button>
            )
          })}
        </div>
        <div className="mt-3 flex items-center justify-between gap-2 border-t border-gray-100 pt-3">
          <p className="text-xs text-muted-foreground">{start ? 'Now pick the last day' : active ? rangeLabel({ from, to }) : 'Pick the first day'}</p>
          {start
            ? <button type="button" onClick={() => done({ from: start, to: '' })} className="rounded-md px-2 py-1 text-xs font-medium text-gray-900 hover:bg-gray-100">From here on</button>
            : active && <button type="button" onClick={() => done({ from: '', to: '' })} className="rounded-md px-2 py-1 text-xs text-gray-500 hover:bg-gray-100 hover:text-gray-900">Clear</button>}
        </div>
      </div>
    </div>
  )

  return (
    <>
      <button ref={btn} type="button" onClick={() => (open ? setOpen(false) : show())} aria-haspopup="dialog" aria-expanded={open}
        aria-label={active ? `Dates: ${rangeLabel({ from, to })}` : label}
        className={cn('inline-flex shrink-0 items-center gap-2 rounded-lg border border-input bg-white px-3 shadow-xs outline-none transition-[color,box-shadow,border-color] hover:border-gray-300 focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/30',
          size === 'sm' ? 'h-8 text-[13px]' : 'h-9 text-sm', className)}>
        <CalendarRange className="size-4 shrink-0 text-gray-400" />
        <span className={cn('truncate', active ? 'text-gray-900' : 'text-gray-500')}>{active ? rangeLabel({ from, to }) : label}</span>
        {active && (
          <span role="button" tabIndex={-1} aria-label="Clear dates" onClick={(e) => { e.stopPropagation(); done({ from: '', to: '' }) }} className="-mr-1 inline-flex size-5 items-center justify-center rounded-md text-gray-400 hover:bg-gray-100 hover:text-gray-700">
            <X className="size-3.5" />
          </span>
        )}
      </button>
      {open && createPortal(pos.sheet ? (
        <>
          <div className="pointer-events-auto fixed inset-0 z-[9998] bg-black/40" />
          <div ref={pop} role="dialog" aria-label="Choose dates" data-datepicker-popup="" className="pointer-events-auto fixed inset-x-0 bottom-0 z-[9999] rounded-t-2xl bg-white pb-6 shadow-2xl animate-in slide-in-from-bottom duration-200">{body}</div>
        </>
      ) : (
        <div ref={pop} role="dialog" aria-label="Choose dates" data-datepicker-popup="" style={{ position: 'fixed', top: pos.top, left: pos.left, width: W, zIndex: 9999 }}
          className="pointer-events-auto overflow-hidden rounded-xl border border-gray-200/80 bg-white shadow-lg animate-in fade-in-0 duration-100">{body}</div>
      ), document.body)}
    </>
  )
}
